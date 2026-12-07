import { IconButton, SidebarItem, SidebarSection } from '@anvil/ui';
import { formatThreadTime, listThreads, UNTITLED_THREAD_TITLE } from './threadList';
import { chooseThread, getActiveThreadId, startThread, useChosenThreadId } from './threadSelection';
import { useChatFacts } from './useChatFacts';

export function ChatSidebar() {
  const { facts } = useChatFacts();
  const threads = listThreads(facts);
  const activeId = getActiveThreadId(useChosenThreadId(), threads);
  const now = new Date();
  const isActiveListed = threads.some((thread) => thread.id === activeId);

  return (
    <SidebarSection
      title="Threads"
      action={<IconButton icon="plus" label="New thread" onClick={startThread} />}
    >
      {isActiveListed ? null : (
        <SidebarItem label={UNTITLED_THREAD_TITLE} current onSelect={() => {}} />
      )}
      {threads.map((thread) => (
        <SidebarItem
          key={thread.id}
          label={thread.title}
          meta={formatThreadTime(thread.lastActiveAt, now)}
          current={thread.id === activeId}
          onSelect={() => chooseThread(thread.id)}
        />
      ))}
    </SidebarSection>
  );
}
