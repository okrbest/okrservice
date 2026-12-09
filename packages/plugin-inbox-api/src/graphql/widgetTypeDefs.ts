export const types = ({
  products,
  knowledgeBase,
  cloudflareCalls,
  tickets,
  sales,
}) => `
  ${
    products
      ? `
    extend type Product @key(fields: "_id") {
      _id: String! @external
    }
    extend type ProductCategory @key(fields: "_id") {
      _id: String! @external
    }
    extend type ActivityLog @key(fields: "_id") {
      _id: String! @external
    }
    `
      : ''
  }
  ${
    tickets
      ? `
  extend type Ticket @key(fields: "_id") {
    _id: String! @external
    customerName: String
  }
  extend type TicketComment @key(fields: "_id") {
    _id: String! @external
  }

  # 위젯 티켓 "새 탭에서 보기" — 열쇠 원문은 발급 응답으로 한 번만 내려간다
  type WidgetTicketViewLink {
    token: String!
    expiresAt: Date!
  }

  # ticket은 화면에 필요한 항목만 담은 JSON(번호·제목·상태·설명·구분·접수일·단계·첨부)
  type WidgetTicketView {
    ticket: JSON
    stages: [JSON]
    comments: [TicketComment]
    activityLogs: [ActivityLog]
    allowedFileTypes: [String]
  }

  # 위젯 고객의 접수 후 티켓 수정. ticket은 수정 화면에 채울 항목만 담은 JSON(제목·구분·설명·첨부·공개 설정), canEdit일 때만
  type WidgetTicketEditState {
    canEdit: Boolean!
    canEditContent: Boolean!
    ticket: JSON
  }`
      : ``
  }
  ${
    sales
      ? `
  extend type Deal @key(fields: "_id") {
    _id: String! @external
  }`
      : ``
  }

    extend type Field @key(fields: "_id") {
      _id: String! @external
    }

 

  ${
    knowledgeBase
      ? `
    extend type KnowledgeBaseArticle @key(fields: "_id") {
      _id: String! @external
    }

    extend type KnowledgeBaseTopic @key(fields: "_id") {
      _id: String! @external
    }
    `
      : ''
  }

  type MessengerConnectResponse {
    integrationId: String
    uiOptions: JSON
    languageCode: String
    messengerData: JSON
    ticketData: JSON
    dealData: JSON
    customerId: String
    visitorId: String
    brand: Brand
    ${cloudflareCalls ? 'callData: CloudflareCallsData' : ''}
  }
  type TicketTypeMessenger {
    ticketLabel: String
    ticketToggle: Boolean,
    ticketStageId: String
    ticketPipelineId: String
    ticketBoardId: String
  }
  type ConversationDetailResponse {
    _id: String
    messages: [ConversationMessage]
    operatorStatus: String
    participatedUsers: [User]
    readUsers: [User]
    botData:JSON
    persistentMenus:JSON
    botGreetMessage:String
    fromBot:Boolean
    getStarted:Boolean
    isOnline: Boolean
    supporters: [User]
  }



  extend type User {
    isOnline: Boolean
  }

  type MessengerSupportersResponse {
    supporters: [User]
    isOnline: Boolean
  }
`;

export const queries = ({ products, knowledgeBase, tickets, sales }) => `
  widgetsConversations(integrationId: String!, customerId: String, visitorId: String): [Conversation]
  widgetsConversationDetail(_id: String, integrationId: String!): ConversationDetailResponse
  widgetsGetMessengerIntegration(brandCode: String!): Integration
  ${
    tickets
      ? `
  widgetsTicketCustomerDetail(customerId: String, type: String): Customer
  widgetsTicketComments(typeId: String!, type: String!): [TicketComment]
  widgetsTicketActivityLogs(contentType: String!, contentId: String): [ActivityLog]
  widgetsTicketList(customerId: String!, includeCompanyTickets: Boolean, companyName: String): [Ticket]
  widgetsTicketStages(stageId: String!): [JSON]
  widgetsTicketView(token: String!): WidgetTicketView
  widgetsTicketEditState(customerId: String!, ticketId: String!): WidgetTicketEditState
  `
      : ``
  }
  widgetsMessages(conversationId: String): [ConversationMessage]
  widgetsUnreadCount(conversationId: String): Int
  widgetsTotalUnreadCount(integrationId: String!, customerId: String, visitorId: String): Int
  widgetsMessengerSupporters(integrationId: String!): MessengerSupportersResponse
  widgetsGetEngageMessage(integrationId: String, customerId: String, visitorId: String, browserInfo: JSON!): ConversationMessage

  ${
    knowledgeBase
      ? `
      widgetsKnowledgeBaseArticles(topicId: String!, searchString: String) : [KnowledgeBaseArticle]
      widgetsKnowledgeBaseTopicDetail(_id: String!): KnowledgeBaseTopic
    `
      : ''
  }


  widgetsProductCategory(_id: String!): ProductCategory
  ${
    sales
      ? `
  widgetsGetDealFields(boardId: String!, pipelineId: String!): JSON
  `
      : ``
  }
`;

export const mutations = ({ tickets, sales }) => `
  widgetsMessengerConnect(
    brandCode: String!
    email: String
    phone: String
    code: String
    isUser: Boolean

    companyData: JSON
    data: JSON

    visitorId: String
    cachedCustomerId: String
    deviceToken: String
  ): MessengerConnectResponse

  widgetsSaveBrowserInfo(
    visitorId: String
    customerId: String
    browserInfo: JSON!
  ): ConversationMessage

  widgetsInsertMessage(
    integrationId: String!
    customerId: String
    payload: String
    visitorId: String
    conversationId: String
    message: String,
    attachments: [AttachmentInput],
    contentType: String,
    skillId: String
  ): ConversationMessage

  widgetBotRequest(
    customerId: String
    payload: String
    visitorId: String
    conversationId: String
    integrationId: String!,
    message: String!
    type: String!
    ): JSON

  widgetsReadConversationMessages(conversationId: String): JSON
  widgetsSaveCustomerGetNotified(customerId: String, visitorId: String, type: String!, value: String!): JSON

  widgetsSendEmail(
    toEmails: [String]
    fromEmail: String
    title: String
    content: String
    customerId: String
    formId: String
    attachments: [AttachmentInput]
  ): String

  widgetGetBotInitialMessage(integrationId: String): JSON

  widgetsLeadIncreaseViewCount(formId: String!): JSON
  widgetsSendTypingInfo(conversationId: String!, text: String): String

  widgetsTicketCustomersEdit(customerId: String, firstName: String, lastName: String, emails: [String], phones: [String], companyName: String, siteCompanyName: String): Customer

  ${
    tickets
      ? `widgetsTicketCheckProgressForget(email: String, phoneNumber: String): JSON
  widgetsTicketCheckProgress(number: String!): Ticket
  widgetsTicketCommentAdd(
    type: String!
    typeId: String!
    content: String!
    userType: String!
    customerId: String
    attachments: [AttachmentInput]
  ): TicketComment
  widgetsTicketCommentEdit(_id: String!, content: String!): TicketComment
  widgetsTicketCommentsRemove(_id: String!): String
  widgetsTicketViewLinkCreate(customerId: String!, ticketId: String!): WidgetTicketViewLink
  widgetsTicketViewCommentAdd(
    token: String!
    content: String!
    attachments: [AttachmentInput]
  ): TicketComment
  widgetsTicketEdit(
    customerId: String!
    ticketId: String!
    type: String
    description: String
    attachments: [AttachmentInput]
    visibility: String
  ): WidgetTicketEditState
  widgetTicketCreated(
    name: String!
    description: String
    attachments: [AttachmentInput]
    stageId: String!
    type: String!
    customerIds: [String!]!
    visibility: String
    companyName: String
  ): Ticket`
      : ``
  }
  ${
    sales
      ? `widgetDealCreated(
    name: String!
    description: String
    attachments: [AttachmentInput]
    stageId: String!
    customerIds: [String!]!
    amount: Float
    closeDate: Date
    customFieldsData: JSON
  ): Deal`
      : ``
  }
`;
