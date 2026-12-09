import * as strip from 'strip';

import {
  CONVERSATION_OPERATOR_STATUS,
  CONVERSATION_STATUSES,
  MESSAGE_TYPES,
} from '../../models/definitions/constants';
import {
  IAttachment,
  IIntegrationDocument,
  IMessengerDataMessagesItem,
} from '../../models/definitions/integrations';
import { IContext, IModels } from '../../connectionResolver';
import { debugError, debugInfo } from '@erxes/api-utils/src/debuggers';
import { getEnv, sendToWebhook } from '@erxes/api-utils/src';
import {
  handleAutomation,
  sendAutomationsMessage,
  sendCoreMessage,
  sendIntegrationsMessage,
  sendTicketsMessage,
  sendSalesMessage,
} from '../../messageBroker';
import { getConfig } from '../../utils';
import {
  hashTicketViewToken,
  validateTicketViewComment,
} from '../../ticketViewWidget';
import { validateWidgetTicketEdit } from '../../widgetTicketEdit';
import { linkWidgetCustomerToCompany } from '../../widgetCompanyLink';
import { resolveWidgetTicketCompanyIds } from '../../widgetTicketCompany';
import { keepOnlySiteCompanyOnFirstEmail } from '../../widgetVisitorCompanies';

import { AUTO_BOT_MESSAGES } from '../../models/definitions/constants';
import EditorAttributeUtil from '@erxes/api-utils/src/editorAttributeUtils';
import { IBrowserInfo } from '@erxes/api-utils/src/definitions/common';
import { VERIFY_EMAIL_TRANSLATIONS } from '../../constants';
import { compileFunction } from 'vm';
import fetch from 'node-fetch';
import { getServices } from '@erxes/api-utils/src/serviceDiscovery';
import graphqlPubsub from '@erxes/api-utils/src/graphqlPubsub';
import { isEnabled } from '@erxes/api-utils/src/serviceDiscovery';
import redis from '@erxes/api-utils/src/redis';
import { trackViewPageEvent } from '../../events';

function escapeRegExpForWidgetCustomerLookup(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 다른 고객이 이미 같은 연락처를 쓰는지 조회 (위젯 방문자 제외).
 *
 * - 폼에 이메일을 적었으면 **이메일로만** 충돌을 판단한다. (이메일 매칭 실패 후
 *   전화로 다른 고객을 잡으면, 입력 이메일과 무관한 레코드에 딜이 붙는 문제가 생김)
 * - 이메일이 비어 있고 전화만 있으면 전화로만 조회한다.
 */
async function findWidgetContactConflictCustomerId(
  subdomain: string,
  excludeCustomerId: string,
  emailRaw?: string,
  phoneRaw?: string,
): Promise<string | null> {
  const base: Record<string, any> = {
    status: { $ne: 'deleted' },
    _id: { $ne: excludeCustomerId },
  };

  const email = typeof emailRaw === 'string' ? emailRaw.trim() : '';
  if (email) {
    const other = await sendCoreMessage({
      subdomain,
      action: 'customers.findOne',
      data: {
        ...base,
        $or: [
          { primaryEmail: email },
          { emails: { $in: [email] } },
          {
            primaryEmail: {
              $regex: `^${escapeRegExpForWidgetCustomerLookup(email)}$`,
              $options: 'i',
            },
          },
        ],
      },
      isRPC: true,
      defaultValue: null,
    });
    if (other && other._id) {
      return String(other._id);
    }
    return null;
  }

  const phone = typeof phoneRaw === 'string' ? phoneRaw.trim() : '';
  if (phone) {
    const other = await sendCoreMessage({
      subdomain,
      action: 'customers.findOne',
      data: {
        ...base,
        $or: [{ primaryPhone: phone }, { phones: { $in: [phone] } }],
      },
      isRPC: true,
      defaultValue: null,
    });
    if (other && other._id) {
      return String(other._id);
    }
  }

  return null;
}

interface IWidgetEmailParams {
  toEmails: string[];
  fromEmail: string;
  title: string;
  content: string;
  customerId?: string;
  formId?: string;
  attachments?: IAttachment[];
}

interface ITicketWidget {
  name: string;
  description: string;
  attachments: IAttachment[];
  stageId: string;
  type: string; // consider narrowing this down to specific ticket types, e.g., "request" | "issue"
  customerIds: string[];
  // 위젯이 열린 사이트가 넘긴 회사 이름 — 티켓에 붙일 회사를 찾는 데만 쓴다
  companyName?: string | null;
}

interface IDealWidget {
  name: string;
  description?: string;
  attachments?: IAttachment[];
  stageId: string;
  customerIds: string[];
  amount?: number;
  closeDate?: Date;
  customFieldsData?: Array<{ field: string; value: any }>;
}

export const pConversationClientMessageInserted = async (
  models,
  subdomain,
  message: { _id: string; [other: string]: any },
) => {
  const conversation = await models.Conversations.findOne(
    {
      _id: message.conversationId,
    },
    { integrationId: 1 },
  );

  let integration;

  if (conversation) {
    integration = await models.Integrations.findOne(
      {
        _id: conversation.integrationId,
      },
      { _id: 1, name: 1 },
    );
  }

  let channelMemberIds: string[] = [];

  if (integration) {
    const channels = await models.Channels.find(
      {
        integrationIds: { $in: [integration._id] },
      },
      { _id: 1, memberIds: 1 },
    );

    for (const channel of channels) {
      channelMemberIds = [...channelMemberIds, ...(channel.memberIds || [])];
    }
  }

  graphqlPubsub.publish(`conversationMessageInserted:${conversation._id}`, {
    conversationMessageInserted: message,
    subdomain,
    conversation,
    integration,
  });

  for (const userId of channelMemberIds) {
    graphqlPubsub.publish(
      `conversationClientMessageInserted:${subdomain}:${userId}`,
      {
        conversationClientMessageInserted: message,
        subdomain,
        conversation,
        integration,
      },
    );
  }

  if (message.content) {
    sendCoreMessage({
      subdomain,
      action: 'sendMobileNotification',
      data: {
        title: integration ? integration.name : 'New message',
        body: message.content,
        receivers: channelMemberIds,
        data: {
          type: 'conversation',
          id: conversation._id,
        },
      },
    });
  }
};

export const getMessengerData = async (
  models: IModels,
  integration: IIntegrationDocument,
  subdomain,
) => {
  let messagesByLanguage: IMessengerDataMessagesItem | null = null;
  let messengerData = integration.messengerData;

  if (messengerData) {
    if (messengerData.toJSON) {
      messengerData = messengerData.toJSON();
    }

    const languageCode = integration.languageCode || 'en';
    const messages = (messengerData || {}).messages;

    if (messages) {
      messagesByLanguage = messages[languageCode];
    }

    if (
      messengerData &&
      messengerData.hideWhenOffline &&
      messengerData.availabilityMethod === 'auto'
    ) {
      const isOnline = await models.Integrations.isOnline(integration);
      if (!isOnline) {
        messengerData.showChat = false;
      }
    }
  }

  // knowledgebase app =======
  const kbApp: any = await models.MessengerApps.findOne({
    kind: 'knowledgebase',
    'credentials.integrationId': integration._id,
  });
  const topicId = kbApp && kbApp.credentials ? kbApp.credentials.topicId : null;

  // lead app ==========
  const leadApps: any[] = await models.MessengerApps.find({
    kind: 'lead',
    'credentials.integrationId': integration._id,
  });
  const formCodes = [] as string[];

  for (const app of leadApps) {
    if (app && app.credentials) {
      formCodes.push(app.credentials.formCode);
    }
  }

  // website app ============
  const websiteApps = await models.MessengerApps.find({
    kind: 'website',
    'credentials.integrationId': integration._id,
  });
  let getStartedCondition: { isSelected?: boolean } | false = false;
  if (isEnabled('automations')) {
    const getStarted = await sendAutomationsMessage({
      subdomain,
      action: 'trigger.find',
      data: {
        query: {
          triggerType: 'inbox:messages',
          botId: integration._id,
        },
      },
      isRPC: true,
    }).catch((error) => {
      throw error;
    });

    getStartedCondition = (
      getStarted[0]?.triggers[0]?.config?.conditions || []
    ).find((condition) => condition.type === 'getStarted');
  }

  const allowedFileTypes = await getConfig(
    'WIDGETS_UPLOAD_FILE_TYPES',
    '',
    models,
    subdomain,
  );
  const fileTypesArray =
    typeof allowedFileTypes === 'string'
      ? allowedFileTypes
          .split(',')
          .map((type) => type.trim())
          .filter((type) => type)
      : allowedFileTypes || [];

  return {
    ...(messengerData || {}),
    getStarted: getStartedCondition ? getStartedCondition.isSelected : false,
    messages: messagesByLanguage,
    knowledgeBaseTopicId: topicId,
    websiteApps,
    formCodes,
    allowedFileTypes: fileTypesArray,
  };
};

const createVisitor = async (subdomain: string, visitorId: string) => {
  const customer = await sendCoreMessage({
    subdomain,
    action: 'customers.createCustomer',
    data: {
      state: 'visitor',
      visitorId,
    },
    isRPC: true,
  });

  await sendCoreMessage({
    subdomain,
    action: 'visitor.convertRequest',
    data: {
      visitorId,
    },
  });

  return customer;
};

const widgetMutations = {
  async widgetTicketCreated(
    _root,
    { companyName, ...doc }: ITicketWidget,
    { subdomain }: IContext,
  ) {
    // 접수한 사이트의 회사 1개만(없으면 빈 배열) — 고객의 다른 회사가 자동으로 붙지 않게 항상 넘긴다
    const companyIds = await resolveWidgetTicketCompanyIds(
      sendCoreMessage,
      subdomain,
      companyName,
    );

    return await sendTicketsMessage({
      subdomain,
      action: 'widgets.createTicket',
      data: {
        doc: { ...doc, companyIds },
      },
      isRPC: true,
    });
  },
  async widgetDealCreated(_root, doc: IDealWidget, { subdomain }: IContext) {
    return await sendSalesMessage({
      subdomain,
      action: 'widgets.createDeal',
      data: {
        doc,
      },
      isRPC: true,
    });
  },
  async widgetsTicketCustomersEdit(
    _root,
    args: {
      customerId?: string;
      firstName?: string;
      lastName?: string;
      emails?: string[];
      phones?: string[];
      companyName?: string;
      siteCompanyName?: string | null;
    },
    { models, subdomain }: IContext,
  ) {
    const {
      customerId,
      firstName,
      lastName,
      emails,
      phones,
      companyName,
      siteCompanyName,
    } = args;
    if (!customerId) {
      throw new Error('Customer ID not found');
    }

    // Get customer to find integration and brand
    const existingCustomer = await sendCoreMessage({
      subdomain,
      action: 'customers.findOne',
      data: { _id: customerId },
      isRPC: true,
      defaultValue: null,
    });

    if (!existingCustomer) {
      throw new Error('Customer not found');
    }

    // Get integration to find brand
    let brandId: string | null = null;
    if (existingCustomer.integrationId) {
      const integration = await models.Integrations.findOne({
        _id: existingCustomer.integrationId,
        kind: 'messenger',
      }).lean();

      if (integration?.brandId != null) {
        brandId = integration.brandId as string;
      }
    }

    const conflictCustomerId = await findWidgetContactConflictCustomerId(
      subdomain,
      customerId,
      emails?.[0],
      phones?.[0],
    );

    let customer: any = null;

    if (conflictCustomerId) {
      // 이미 동일 이메일/전화의 고객이 있으면 방문자 레코드에 연락처를 올리지 않고 기존 고객만 갱신·반환 (딜/티켓은 이 _id로 생성)
      const docSafe: Record<string, any> = {};
      if (firstName !== undefined && firstName !== null) {
        docSafe.firstName = firstName;
      }
      if (lastName !== undefined && lastName !== null) {
        docSafe.lastName = lastName;
      }

      if (Object.keys(docSafe).length > 0) {
        customer = await sendCoreMessage({
          subdomain,
          action: 'customers.updateCustomer',
          data: {
            _id: conflictCustomerId,
            doc: docSafe,
          },
          isRPC: true,
          defaultValue: null,
        });
      } else {
        customer = await sendCoreMessage({
          subdomain,
          action: 'customers.findOne',
          data: { _id: conflictCustomerId },
          isRPC: true,
          defaultValue: null,
        });
      }
    } else {
      // Update visitor: primaryEmail/primaryPhone 포함해 연락처에 이메일·전화번호 저장
      const doc: Record<string, any> = {};
      if (firstName !== undefined && firstName !== null)
        doc.firstName = firstName;
      if (lastName !== undefined && lastName !== null) doc.lastName = lastName;
      if (emails !== undefined && Array.isArray(emails)) {
        doc.emails = emails;
        doc.primaryEmail = emails[0] ?? undefined;
      }
      if (phones !== undefined && Array.isArray(phones)) {
        doc.phones = phones;
        doc.primaryPhone = phones[0] ?? undefined;
      }
      // 위젯에서 제출한 고객정보는 이메일/전화번호가 있으면 무조건 유효함으로 저장
      if (doc.primaryEmail) doc.emailValidationStatus = 'valid';
      if (doc.primaryPhone) doc.phoneValidationStatus = 'valid';

      customer = await sendCoreMessage({
        subdomain,
        action: 'customers.updateCustomer',
        data: {
          _id: customerId,
          doc,
        },
        isRPC: true,
        defaultValue: null,
      });

      // 이메일 없는 방문자에 이메일이 처음 저장되면 쌓인 회사는 사이트 회사 1개만 남긴다
      // (저장이 성공한 뒤에만, 판단은 저장 전 기록 기준)
      if (customer?._id) {
        await keepOnlySiteCompanyOnFirstEmail(sendCoreMessage, subdomain, {
          visitor: existingCustomer,
          email: doc.primaryEmail,
          siteCompanyName,
        });
      }
    }

    const linkCustomerId = customer?._id ? String(customer._id) : customerId;

    // Handle company if companyName is provided
    let companyLinkWarning: string | null = null;

    if (companyName && companyName.trim()) {
      const trimmedCompanyName = companyName.trim();

      try {
        // Find company by primaryName or names array
        let company = await sendCoreMessage({
          subdomain,
          action: 'companies.findOne',
          data: {
            $or: [
              { primaryName: trimmedCompanyName },
              { names: { $in: [trimmedCompanyName] } },
            ],
            status: { $ne: 'deleted' },
          },
          isRPC: true,
          defaultValue: null,
        });

        if (!company) {
          // Create new company
          const companyData: {
            primaryName: string;
            names: string[];
            scopeBrandIds?: string[];
          } = {
            primaryName: trimmedCompanyName,
            names: [trimmedCompanyName],
          };

          if (brandId) {
            companyData.scopeBrandIds = [brandId];
          }

          company = await sendCoreMessage({
            subdomain,
            action: 'companies.createCompany',
            data: companyData,
            isRPC: true,
            defaultValue: null,
          });

          if (!company) {
            companyLinkWarning = `Company "${trimmedCompanyName}" could not be created`;
          }
        } else if (
          brandId &&
          company.scopeBrandIds &&
          !company.scopeBrandIds.includes(brandId)
        ) {
          // Update company to add brand if not already included
          await sendCoreMessage({
            subdomain,
            action: 'companies.updateCompany',
            data: {
              _id: company._id,
              doc: {
                scopeBrandIds: [...(company.scopeBrandIds || []), brandId],
              },
            },
            isRPC: true,
            defaultValue: null,
          });
        }

        // Link company to customer using addConformity (handles duplicates)
        if (customer && company?._id) {
          const conformityResult = await sendCoreMessage({
            subdomain,
            action: 'conformities.addConformity',
            data: {
              mainType: 'customer',
              mainTypeId: linkCustomerId,
              relType: 'company',
              relTypeId: company._id,
            },
            isRPC: true,
            defaultValue: null,
          });

          if (!conformityResult && !companyLinkWarning) {
            companyLinkWarning = `Company "${trimmedCompanyName}" could not be linked to customer`;
          }
        }
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        companyLinkWarning = `Failed to process company "${trimmedCompanyName}": ${errorMessage}`;

        // Log only in development environment
        if (process.env.NODE_ENV !== 'production') {
          console.debug(
            '[widgetsTicketCustomersEdit] Company handling error:',
            errorMessage,
          );
        }
      }
    }

    // Return customer with optional warning about company linking
    if (customer && companyLinkWarning) {
      return {
        ...customer,
        _warning: companyLinkWarning,
      };
    }

    return customer;
  },
  async widgetsTicketCheckProgressForget(
    _root,
    args: {
      email?: string;
      phoneNumber?: string;
    },
    { subdomain }: IContext,
  ) {
    const { email, phoneNumber } = args;
    return sendTicketsMessage({
      subdomain,
      action: 'widgets.fetchTicketProgressForget',
      data: {
        email,
        phoneNumber,
      },
      isRPC: true,
    });
  },

  async widgetsTicketCommentAdd(
    _root,
    args: {
      type: string;
      typeId: string;
      content: string;
      userType: string;
      customerId: string;
      attachments?: IAttachment[];
    },
    { subdomain }: IContext,
  ) {
    const { type, typeId, content, userType, customerId, attachments } = args;
    return await sendTicketsMessage({
      subdomain,
      action: 'widgets.commentAdd',
      data: {
        type,
        typeId,
        content,
        userType,
        customerId,
        attachments: attachments || [],
      },
      isRPC: true,
    });
  },
  // 위젯 티켓 "새 탭에서 보기" 열쇠 발급. 고객이 위젯에서 볼 수 있는 티켓만 허용(tickets-api가 판단).
  async widgetsTicketViewLinkCreate(
    _root,
    args: { customerId: string; ticketId: string },
    { subdomain }: IContext,
  ) {
    const { customerId, ticketId } = args;

    return await sendTicketsMessage({
      subdomain,
      action: 'widgets.ticketViewLink.create',
      data: { customerId, ticketId },
      isRPC: true,
    });
  },

  // 위젯 고객의 접수 후 티켓 수정. 제목은 받지 않는다. 형식만 여기서 보고,
  // 본인·단계·보관 판단과 저장은 tickets-api가 한다(TICKET_EDIT_* 오류를 그대로 넘김)
  async widgetsTicketEdit(
    _root,
    args: {
      customerId: string;
      ticketId: string;
      type?: string;
      description?: string;
      attachments?: IAttachment[];
      visibility?: string;
    },
    { subdomain }: IContext,
  ) {
    validateWidgetTicketEdit(args);

    const { customerId, ticketId, type, description, attachments, visibility } =
      args;

    return sendTicketsMessage({
      subdomain,
      action: 'widgets.ticketEdit.save',
      data: {
        customerId,
        ticketId,
        type: type ?? undefined,
        description: description ?? undefined,
        attachments: attachments ?? undefined,
        visibility: visibility ?? undefined,
      },
      isRPC: true,
    });
  },

  // 새 탭에서 댓글 등록. 대상 티켓과 작성 고객은 열쇠에서만 정한다(입력으로 티켓 id를 받지 않음).
  // 글 길이·첨부 개수·첨부 주소 형식을 검사하고, 티켓이 없거나 보관됐으면 TICKET_VIEW_NOT_FOUND.
  async widgetsTicketViewCommentAdd(
    _root,
    args: { token: string; content: string; attachments?: IAttachment[] },
    { subdomain }: IContext,
  ) {
    const { token, content, attachments } = args;

    validateTicketViewComment({ content, attachments });

    const link = await sendTicketsMessage({
      subdomain,
      action: 'widgets.ticketViewLink.use',
      data: { tokenHash: hashTicketViewToken(token), forComment: true },
      isRPC: true,
    });

    return await sendTicketsMessage({
      subdomain,
      action: 'widgets.commentAdd',
      data: {
        type: 'ticket',
        typeId: link.ticketId,
        content,
        userType: 'client',
        customerId: link.customerId,
        attachments: (attachments || []).map(({ url, name, type, size }) => ({
          url,
          name,
          type,
          size,
        })),
      },
      isRPC: true,
    });
  },

  async widgetsTicketCommentsRemove(
    _root,
    args: {
      _id: string;
    },
    { subdomain }: IContext,
  ) {
    const { _id } = args;
    await sendTicketsMessage({
      subdomain,
      action: 'widgets.comment.remove',
      data: {
        _id,
      },
      isRPC: true,
    });
    return 'deleted';
  },

  async widgetsTicketCommentEdit(
    _root,
    args: {
      _id: string;
      content: string;
    },
    { subdomain }: IContext,
  ) {
    const { _id, content } = args;
    return await sendTicketsMessage({
      subdomain,
      action: 'widgets.comment.edit',
      data: {
        _id,
        content,
      },
      isRPC: true,
    });
  },

  async widgetsTicketCheckProgress(
    _root,
    args: {
      number?: string;
    },
    { models, subdomain }: IContext,
  ) {
    const { number } = args;
    return sendTicketsMessage({
      subdomain,
      action: 'widgets.fetchTicketProgress',
      data: {
        number,
      },
      isRPC: true,
    });
  },
  async widgetsLeadIncreaseViewCount(
    _root,
    { formId }: { formId: string },
    { models }: IContext,
  ) {
    return models.Integrations.increaseViewCount(formId);
  },

  /*
   * Create a new customer or update existing customer info
   * when connection established
   */
  async widgetsMessengerConnect(
    _root,
    args: {
      brandCode: string;
      email?: string;
      phone?: string;
      code?: string;
      isUser?: boolean;
      companyData?: any;
      data?: any;
      cachedCustomerId?: string;
      deviceToken?: string;
      visitorId?: string;
    },
    { models, subdomain, user }: IContext,
  ) {
    const {
      brandCode,
      email,
      phone,
      code,
      isUser,
      companyData,
      data,

      cachedCustomerId,
      deviceToken,
      visitorId,
    } = args;

    const customData = data;

    // find brand
    const brand = await sendCoreMessage({
      subdomain,
      action: 'brands.findOne',
      data: {
        query: {
          code: brandCode,
        },
      },
      isRPC: true,
      defaultValue: {},
    });

    if (!brand) {
      throw new Error('Invalid configuration');
    }

    // find integration
    const integration = await models.Integrations.findOne({
      brandId: brand._id,
      kind: 'messenger',
    });

    if (!integration) {
      throw new Error('Integration not found');
    }

    let customer;

    if (cachedCustomerId || email || phone || code) {
      customer = await sendCoreMessage({
        subdomain,
        action: 'customers.getWidgetCustomer',
        data: {
          integrationId: integration._id,
          cachedCustomerId,
          email,
          phone,
          code,
        },
        isRPC: true,
      });

      const doc = {
        integrationId: integration._id,
        email,
        phone,
        code,
        isUser,
        deviceToken,
        scopeBrandIds: [brand._id],
      };

      customer = customer
        ? await sendCoreMessage({
            subdomain,
            action: 'customers.updateMessengerCustomer',
            data: {
              _id: customer._id,
              doc,
              customData,
            },
            isRPC: true,
          })
        : await sendCoreMessage({
            subdomain,
            action: 'customers.createMessengerCustomer',
            data: {
              doc,
              customData,
            },
            isRPC: true,
          });
    }

    if (visitorId) {
      await sendCoreMessage({
        subdomain,
        action: 'visitor.createOrUpdate',
        data: {
          visitorId,
          integrationId: integration._id,
          scopeBrandIds: [brand._id],
        },
      });
    }

    // get or create company
    if (companyData && companyData.name) {
      let company = await sendCoreMessage({
        subdomain,
        action: 'companies.findOne',
        data: companyData,
        isRPC: true,
      });

      const { customFieldsData, trackedData } = await sendCoreMessage({
        subdomain,
        action: 'fields.generateCustomFieldsData',
        data: {
          customData: companyData,
          contentType: 'core:company',
        },
        isRPC: true,
      });

      companyData.customFieldsData = customFieldsData;
      companyData.trackedData = trackedData;

      if (!company) {
        companyData.primaryName = companyData.name;
        companyData.names = [companyData.name];

        company = await sendCoreMessage({
          subdomain,
          action: 'companies.createCompany',
          data: {
            ...companyData,
            scopeBrandIds: [brand._id],
          },
          isRPC: true,
        });
      } else {
        company = await sendCoreMessage({
          subdomain,
          action: 'companies.updateCompany',
          data: {
            _id: company._id,
            doc: companyData,
            scopeBrandIds: [brand._id],
          },
          isRPC: true,
        });
        sendAutomationsMessage({
          subdomain,
          action: 'trigger',
          data: { type: 'core:company', targets: [company] },
          isRPC: true,
          defaultValue: null,
        });
      }

      // 같은 연결이 이미 있으면 새로 만들지 않는다(접속마다 중복이 쌓이던 문제)
      await linkWidgetCustomerToCompany(
        sendCoreMessage,
        subdomain,
        customer?._id,
        company?._id,
      );
    }

    if (!integration.isConnected) {
      await models.Integrations.updateOne(
        { _id: integration._id },
        { $set: { isConnected: true } },
      );

      await sendCoreMessage({
        subdomain,
        action: 'registerOnboardHistory',
        data: {
          type: 'erxesMessagerConnect',
          user,
        },
      });
    }
    return {
      integrationId: integration._id,
      uiOptions: integration.uiOptions,
      languageCode: integration.languageCode,
      ticketData: integration.ticketData,
      dealData: (integration as any).dealData,
      messengerData: await getMessengerData(models, integration, subdomain),
      customerId: customer && customer._id,
      visitorId: customer ? null : visitorId,
      brand,
    };
  },
  /*
   * Create a new message
   */
  async widgetsInsertMessage(
    _root,
    args: {
      integrationId: string;
      customerId?: string;
      visitorId?: string;
      conversationId?: string;
      message: string;
      skillId?: string;
      attachments?: any[];
      contentType: string;
      payload: string;
    },
    { models, subdomain }: IContext,
  ) {
    const {
      integrationId,
      visitorId,
      conversationId,
      message,
      skillId,
      attachments,
      contentType,
      payload,
    } = args;

    if (contentType === MESSAGE_TYPES.VIDEO_CALL_REQUEST) {
      const videoCallRequestMessage = await models.ConversationMessages.findOne(
        { conversationId, contentType },
        { createdAt: 1 },
      ).sort({ createdAt: -1 });

      if (videoCallRequestMessage) {
        const messageTime = new Date(
          videoCallRequestMessage.createdAt,
        ).getTime();

        const nowTime = new Date().getTime();

        let integrationConfigs: Array<{ code: string; value?: string }> = [];

        try {
          integrationConfigs = await sendIntegrationsMessage({
            subdomain,
            action: 'api_to_integrations',
            data: {
              action: 'getConfigs',
            },
            isRPC: true,
          });
        } catch (e) {
          debugError(e);
        }

        const timeDelay = integrationConfigs.find(
          (config) => config.code === 'VIDEO_CALL_TIME_DELAY_BETWEEN_REQUESTS',
        ) || { value: '0' };

        const timeDelayIntValue = parseInt(timeDelay.value || '0', 10);

        const timeDelayValue = isNaN(timeDelayIntValue) ? 0 : timeDelayIntValue;

        if (messageTime + timeDelayValue * 1000 > nowTime) {
          const defaultValue = 'Video call request has already sent';

          const messageForDelay = integrationConfigs.find(
            (config) => config.code === 'VIDEO_CALL_MESSAGE_FOR_TIME_DELAY',
          ) || { value: defaultValue };

          throw new Error(messageForDelay.value || defaultValue);
        }
      }
    }

    const conversationContent = strip(message || '').substring(0, 100);

    let { customerId } = args;

    if (visitorId && !customerId) {
      const customer = await createVisitor(subdomain, visitorId);

      customerId = customer._id;
    }

    // customer can write a message
    // to the closed conversation even if it's closed
    let conversation;

    const integration =
      (await models.Integrations.findOne({ _id: integrationId })) ||
      ({} as any);
    const messengerData = integration.messengerData || {};
    const { botEndpointUrl, botShowInitialMessage, botCheck } = messengerData;
    let botId;
    if (botCheck === true) {
      botId = integration?._id;
    }
    const HAS_BOTENDPOINT_URL = (botEndpointUrl || '').length > 0;

    if (conversationId) {
      conversation = await models.Conversations.findOne({
        _id: conversationId,
      }).lean();
      conversation = await models.Conversations.findByIdAndUpdate(
        conversationId,
        {
          // mark this conversation as unread
          readUserIds: [],

          // reopen this conversation if it's closed
          status: CONVERSATION_STATUSES.OPEN,
        },
        { new: true },
      );
      // create conversation
    } else {
      conversation = await models.Conversations.createConversation({
        botId,
        isBot: !!botId,
        customerId,
        integrationId,
        operatorStatus: HAS_BOTENDPOINT_URL
          ? CONVERSATION_OPERATOR_STATUS.BOT
          : CONVERSATION_OPERATOR_STATUS.OPERATOR,
        status: CONVERSATION_STATUSES.OPEN,
        content: conversationContent,
        ...(skillId ? { skillId } : {}),
      });
    }

    // create message
    const msg = await models.ConversationMessages.createMessage({
      conversationId: conversation._id,
      customerId,
      attachments,
      contentType,
      content: message,
      botId: botId,
    });

    await models.Conversations.updateOne(
      { _id: msg.conversationId },
      {
        $set: {
          // Reopen its conversation if it's closed
          status: CONVERSATION_STATUSES.OPEN,

          // setting conversation's content to last message
          content: conversationContent,

          // Mark as unread
          readUserIds: [],

          customerId,

          // clear visitorId
          visitorId: '',
        },
      },
    );

    // mark customer as active
    await sendCoreMessage({
      subdomain,
      action: 'customers.markCustomerAsActive',
      data: {
        customerId: conversation.customerId,
      },
      isRPC: true,
    });

    await pConversationClientMessageInserted(models, subdomain, msg);
    graphqlPubsub.publish(`conversationMessageInserted:${msg.conversationId}`, {
      conversationMessageInserted: msg,
    });
    if (isEnabled('automations')) {
      await handleAutomation(subdomain, {
        conversationMessage: msg, // Pass msg as conversationMessage
        payload: payload,
      });
    }

    // bot message ================
    if (
      HAS_BOTENDPOINT_URL &&
      !botShowInitialMessage &&
      conversation.operatorStatus === CONVERSATION_OPERATOR_STATUS.BOT
    ) {
      graphqlPubsub.publish(
        `conversationBotTypingStatus:${msg.conversationId}`,
        {
          conversationBotTypingStatus: {
            conversationId: msg.conversationId,
            typing: true,
          },
        },
      );

      try {
        const botRequest = await fetch(
          `${botEndpointUrl}/${conversation._id}`,
          {
            method: 'POST',
            body: JSON.stringify({
              type: 'text',
              text: message,
            }),
            headers: { 'Content-Type': 'application/json' },
          },
        ).then((r) => r.json());

        const { responses } = botRequest;

        const botData =
          responses.length !== 0
            ? responses
            : [
                {
                  type: 'text',
                  text: AUTO_BOT_MESSAGES.NO_RESPONSE,
                },
              ];

        const botMessage = await models.ConversationMessages.createMessage({
          conversationId: conversation._id,
          customerId,
          contentType,
          botData,
        });

        graphqlPubsub.publish(
          `conversationBotTypingStatus:${msg.conversationId}`,
          {
            conversationBotTypingStatus: {
              conversationId: msg.conversationId,
              typing: false,
            },
          },
        );

        graphqlPubsub.publish(
          `conversationMessageInserted:${botMessage.conversationId}`,
          {
            conversationMessageInserted: botMessage,
          },
        );
      } catch (e) {
        debugError(`Failed to connect to BOTPRESS: ${e.message}`);
      }
    }

    const customerLastStatus =
      (await redis.get(`customer_last_status_${customerId}`)) || 'left';

    if (customerLastStatus === 'left' && customerId) {
      await redis.set(`customer_last_status_${customerId}`, 'joined');

      // customer has joined + time
      const conversationMessages =
        await models.Conversations.changeCustomerStatus(
          'joined',
          customerId,
          conversation.integrationId,
        );

      for (const mg of conversationMessages) {
        graphqlPubsub.publish(
          `conversationMessageInserted:${mg.conversationId}`,
          {
            conversationMessageInserted: mg,
          },
        );
      }

      // notify as connected
      graphqlPubsub.publish(`customerConnectionChanged:${customerId}`, {
        customerConnectionChanged: {
          _id: customerId,
          status: 'connected',
        },
      });
    }

    await sendToWebhook({
      subdomain,
      data: {
        action: 'create',
        type: 'inbox:customerMessages',
        params: msg,
      },
    });

    return msg;
  },

  /*
   * Mark given conversation's messages as read
   */
  async widgetsReadConversationMessages(
    _root,
    args: { conversationId: string },
    { models }: IContext,
  ) {
    await models.ConversationMessages.updateMany(
      {
        conversationId: args.conversationId,
        userId: { $exists: true },
        isCustomerRead: { $ne: true },
      },
      { isCustomerRead: true },
      { multi: true },
    );

    return args.conversationId;
  },

  async widgetsSaveCustomerGetNotified(
    _root,
    args,
    { models, subdomain }: IContext,
  ) {
    const { visitorId, customerId } = args;

    if (visitorId && !customerId) {
      const customer = await createVisitor(subdomain, visitorId);
      args.customerId = customer._id;

      await models.ConversationMessages.updateVisitorEngageMessages(
        visitorId,
        customer._id,
      );
      await models.Conversations.updateMany(
        {
          visitorId,
        },
        { $set: { customerId: customer._id, visitorId: '' } },
      );
    }

    return sendCoreMessage({
      subdomain,
      action: 'customers.saveVisitorContactInfo',
      data: args,
      isRPC: true,
    });
  },

  /*
   * Update customer location field
   */
  async widgetsSaveBrowserInfo(
    _root,
    {
      visitorId,
      customerId,
      browserInfo,
    }: { visitorId?: string; customerId?: string; browserInfo: IBrowserInfo },
    { subdomain }: IContext,
  ) {
    // update location

    if (customerId) {
      sendCoreMessage({
        subdomain,
        action: 'customers.updateLocation',
        data: {
          customerId,
          browserInfo,
        },
      });

      sendCoreMessage({
        subdomain,
        action: 'customers.updateSession',
        data: {
          customerId,
        },
      });
    }

    if (visitorId) {
      await sendCoreMessage({
        subdomain,
        action: 'visitor.updateEntry',
        data: {
          data: {
            visitorId,
            location: browserInfo,
          },
        },
      });
    }

    try {
      await trackViewPageEvent(subdomain, {
        visitorId,
        customerId,
        attributes: { url: browserInfo.url },
      });
    } catch (e) {
      /* istanbul ignore next */
      debugError(
        `Error occurred during widgets save browser info ${e.message}`,
      );
    }

    return null;
  },

  async widgetsSendTypingInfo(
    _root,
    args: { conversationId: string; text?: string },
  ) {
    graphqlPubsub.publish(
      `conversationClientTypingStatusChanged:${args.conversationId}`,
      {
        conversationClientTypingStatusChanged: args,
      },
    );

    return 'ok';
  },

  async widgetsSendEmail(
    _root,
    args: IWidgetEmailParams,
    { subdomain, models }: IContext,
  ) {
    const { toEmails, fromEmail, title, content, customerId, formId } = args;

    const attachments = args.attachments || [];

    // do not use Customers.getCustomer() because it throws error if not found
    const customer = await sendCoreMessage({
      subdomain,
      action: 'customers.findOne',
      data: {
        _id: customerId,
      },
      isRPC: true,
    });

    const form = await sendCoreMessage({
      subdomain,
      action: 'formsFindOne',
      data: { _id: formId },
      isRPC: true,
    });

    let finalContent = content;

    if (customer && form) {
      const replacedContent = await new EditorAttributeUtil(
        `${process.env.DOMAIN}/gateway/pl:core`,
        await getServices(),
        subdomain,
      ).replaceAttributes({
        content,
        customer,
        user:
          (await sendCoreMessage({
            subdomain,
            action: 'users.findOne',
            data: {
              _id: form.createdUserId,
            },
            isRPC: true,
            defaultValue: {},
          })) || {},
      });

      finalContent = replacedContent || '';
    }

    let mailAttachment: any = [];

    if (attachments.length > 0) {
      mailAttachment = attachments.map((file) => {
        return {
          filename: file.name || '',
          path: file.url || '',
        };
      });
    }

    const { verifyEmail = false } = form.leadData || {};

    if (verifyEmail) {
      const domain = getEnv({ name: 'DOMAIN', subdomain })
        ? `${getEnv({ name: 'DOMAIN', subdomain })}/gateway`
        : 'http://localhost:4000';

      for (const email of toEmails) {
        const params = Buffer.from(
          JSON.stringify({
            email,
            formId,
            customerId,
          }),
        ).toString('base64');

        const emailValidationUrl = `${domain}/verify?p=${params}`;

        const languageCode = form.languageCode || 'en';
        const text =
          VERIFY_EMAIL_TRANSLATIONS[languageCode] ||
          VERIFY_EMAIL_TRANSLATIONS.en;

        finalContent += `\n<p><a href="${emailValidationUrl}" target="_blank">${text}</a></p>`;

        await sendCoreMessage({
          subdomain,
          action: 'sendEmail',
          data: {
            toEmails: [email],
            fromEmail,
            title,
            template: { data: { content: finalContent } },
            attachments: mailAttachment,
          },
        });
      }

      return;
    }

    await sendCoreMessage({
      subdomain,
      action: 'sendEmail',
      data: {
        toEmails,
        fromEmail,
        title,
        template: { data: { content: finalContent } },
        attachments: mailAttachment,
      },
    });
  },

  async widgetBotRequest(
    _root,
    {
      integrationId,
      conversationId,
      customerId,
      visitorId,
      message,
      payload,
      type,
    }: {
      conversationId?: string;
      customerId?: string;
      visitorId?: string;
      integrationId: string;
      message: string;
      payload: String;
      type: string;
    },
    { models, subdomain }: IContext,
  ) {
    const integration =
      (await models.Integrations.findOne({ _id: integrationId })) ||
      ({} as any);
    if (!integration) {
      throw new Error('Integration not found');
    }

    let msg;
    if (conversationId) {
      msg = await models.ConversationMessages.createMessage({
        conversationId,
        customerId,
        content: message,
        botId: integrationId,
      });
    } else {
      let conversation = await models.Conversations.createConversation({
        botId: integrationId,
        customerId,
        integrationId,
        status: CONVERSATION_STATUSES.OPEN,
        content: message,
      });
      msg = await models.ConversationMessages.createMessage({
        conversationId: conversation._id,
        customerId,
        content: message,
        botId: integrationId,
      });
    }
    graphqlPubsub.publish(`conversationMessageInserted:${msg.conversationId}`, {
      conversationMessageInserted: msg,
    });

    const key = type.includes('persistentMenu') ? 'persistentMenuId' : 'btnId';
    if (isEnabled('automations')) {
      if (key) {
        await handleAutomation(subdomain, {
          conversationMessage: msg,
          payload: { [key]: payload, conversationId, customerId },
        });
      }
    }

    return msg;
  },

  async widgetGetBotInitialMessage(
    _root,
    { integrationId }: { integrationId: string },
    { models }: IContext,
  ) {
    const sessionId = `_${Math.random().toString(36).substr(2, 9)}`;

    await redis.set(
      `bot_initial_message_session_id_${integrationId}`,
      sessionId,
    );

    const integration =
      (await models.Integrations.findOne({ _id: integrationId })) ||
      ({} as any);
    const { botEndpointUrl } = integration.messengerData;

    const botRequest = await fetch(`${botEndpointUrl}/${sessionId}`, {
      method: 'POST',
      body: JSON.stringify({
        type: 'text',
        text: 'getStarted',
      }),
      headers: { 'Content-Type': 'application/json' },
    }).then((r) => r.json());

    await redis.set(
      `bot_initial_message_${integrationId}`,
      JSON.stringify(botRequest.responses),
    );

    return { botData: botRequest.responses };
  },
};

export default widgetMutations;
