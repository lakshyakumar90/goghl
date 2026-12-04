import type { Conversation } from '../api/inbox';

const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ConversationList({ rows, selected, select }: {
  rows: Conversation[];
  selected: string | null;
  select: (row: Conversation) => void;
}) {
  return <ul className="conversation-list">
    {rows.map((row) => <li key={row.contact}>
      <button className="conversation-row" type="button" aria-current={selected === row.contact}
        onClick={() => select(row)}>
        <strong>{row.contact}</strong>
        <span className="row-detail">{row.closed ? 'Closed' : row.assignee ? 'Assigned' : 'Unassigned'}</span>
        <time dateTime={row.activity}>{date.format(new Date(row.activity))}</time>
      </button>
    </li>)}
  </ul>;
}
