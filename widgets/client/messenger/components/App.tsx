import * as React from 'react';

import MessengerContainer from '../containers/Messenger';
import { useConversation } from '../context/Conversation';
import { useTicket } from '../context/Ticket';

type Props = {
  showLauncher: boolean;
};

const App: React.FC<Props> = ({ showLauncher }) => {
  const { isMessengerVisible } = useConversation();
  const { refetchUnreadCount } = useTicket();

  React.useEffect(() => {
    if (isMessengerVisible) {
      refetchUnreadCount();
    }
  }, [isMessengerVisible]);

  return isMessengerVisible ? (
    <div className="erxes-messenger">
      <MessengerContainer />
    </div>
  ) : null;
};

export default App;
