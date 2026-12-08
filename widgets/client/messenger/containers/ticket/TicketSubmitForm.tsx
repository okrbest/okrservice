import * as React from 'react';

import { CUSTOMER_EDIT, TICKET_ADD } from '../../graphql/mutations';
import { gql, useMutation, useQuery } from '@apollo/client';

import { ICustomer } from '../../../types';
import TicketSubmitForm from '../../components/ticket/TicketSubmitForm';
import { connection } from '../../connection';
import { customerDetail } from '../../graphql/queries';
import { getTicketData } from '../../utils/util';
import { readFile } from '../../../utils';
import { useRouter } from '../../context/Router';

interface FileWithUrl extends File {
  url?: string;
}

type Props = {
  loading: boolean;
};

// 사이트(erxesSettings.messenger.companyData)가 넘긴 회사 이름. 없으면 보내지 않는다
const siteCompanyName = (): string | undefined => {
  const name = connection.setting?.companyData?.name;
  return typeof name === 'string' && name.trim() ? name : undefined;
};

const TicketSubmitContainer = (props: Props) => {
  const { setRoute } = useRouter();

  const [files, setFiles] = React.useState<FileWithUrl[]>([]);
  const ticketData = getTicketData();
  const { customerId } = connection.data;
  const [isSubmitted, setIsSubmitted] = React.useState(false);
  const [ticketNumber, setTicketNumber] = React.useState('');
  const [formData, setFormData] = React.useState({
    firstName: '',
    lastName: '',
    phone: 0,
    email: '',
    ticketType: 'inquiry',
    title: '',
    description: '',
    visibility: 'public',
  });

  const {
    data: customer,
    loading: customerLoading,
    refetch: customerRefetch,
  } = useQuery(gql(customerDetail), {
    variables: { customerId },
    skip: !customerId,
  });

  React.useEffect(() => {
    if (customer && customer.widgetsTicketCustomerDetail) {
      const { emails, firstName, lastName, phones } =
        customer.widgetsTicketCustomerDetail || ({} as ICustomer);
      setFormData((prev) => ({
        ...prev,
        firstName,
        lastName,
        phone: phones?.[0]?.replace(/\D/g, '') || '',
        email: emails?.[0] || '',
      }));
    }
  }, [customer]);

  const [ticketAdd, { loading }] = useMutation(TICKET_ADD, {
    onCompleted(data) {
      console.log('[디버그] ticketAdd onCompleted data:', data);

      const { widgetTicketCreated } = data || {};

      console.log('[디버그] 티켓 생성 응답 data:', data);
      console.log('[디버그] 발급된 ticketNumber:', widgetTicketCreated?.number);

      return (
        <>
          {setTicketNumber(widgetTicketCreated.number || '')}
          {setIsSubmitted(true)}
        </>
      );
    },
    onError(error) {
      return alert(error.message);
    },
  });

  const [customerEdit] = useMutation(CUSTOMER_EDIT, {
    fetchPolicy: 'no-cache',
    onCompleted: async (data) => {
      const edited = data?.widgetsTicketCustomersEdit;
      const idForTicket =
        edited?._id != null && String(edited._id) !== ''
          ? String(edited._id)
          : customerId;

      const transformedFiles = files.map((file) => ({
        url: readFile(file.url || ''),
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
      }));

      console.log('[디버그] 티켓 생성 요청 직전', {
        title: formData.title,
        description: formData.description,
        attachments: transformedFiles,
        stageId: ticketData.ticketStageId,
        type: formData.ticketType,
        customerIds: idForTicket ? [idForTicket] : [],
      });

      await ticketAdd({
        variables: {
          name: formData.title,
          description: formData.description,
          attachments: transformedFiles,
          stageId: ticketData.ticketStageId,
          type: formData.ticketType,
          customerIds: idForTicket ? [idForTicket] : [],
          visibility: formData.visibility,
          // 지금 열린 사이트의 회사 — 티켓에는 이 회사 1개만 붙는다(specs/009)
          companyName: siteCompanyName(),
        },
      });

      customerRefetch();
    },
    onError(error) {
      return alert(error.message);
    },
  });

  const handleChange = (e: any) => {
    const { id, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [id]: value,
    }));
  };

  const onSubmit = (e: any) => {
    e.preventDefault();

    return customerEdit({
      variables: {
        customerId,
        firstName: formData.firstName,
        lastName: formData.lastName,
        emails: [formData.email],
        phones: [formData.phone],
      },
    });
  };

  const onButtonClick = () => {
    setRoute('ticket-list');
  };
  return (
    <TicketSubmitForm
      isSubmitted={isSubmitted}
      loading={loading}
      formData={formData}
      ticketNumber={ticketNumber}
      handleSubmit={onSubmit}
      handleChange={handleChange}
      handleButtonClick={onButtonClick}
      handleFiles={setFiles}
      files={files}
      customerLoading={customerId ? customerLoading : false}
    />
  );
};

export default TicketSubmitContainer;
