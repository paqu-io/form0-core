/**
 * "Review wall changes" (`session.js`): the inherited physical values an edit would change
 * (`inherited`, asked under 'ask') and the custom answers a split would copy (`transfers`, asked
 * when copying is off). Its title, message and buttons; the session adds its context.
 */
export function reviewQuestion({ inherited, transfers }) {
  return {
    title: 'Review wall changes',
    message: [
      inherited.length ? `${inherited.length} inherited physical value(s) would change.` : '',
      transfers.length
        ? 'This split copies explicit custom answers and records to the resulting pieces. Confirm that copying is appropriate.'
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    buttons: inherited.length
      ? [
          {
            id: 'apply',
            label: 'Use new defaults' + (transfers.length ? ' and copy answers' : ''),
          },
          {
            id: 'preserve',
            label: 'Keep previous values' + (transfers.length ? ' and copy answers' : ''),
          },
          { id: 'cancel', label: 'Cancel operation' },
        ]
      : [
          { id: 'apply', label: 'Copy answers' },
          { id: 'cancel', label: 'Cancel operation' },
        ],
  };
}
