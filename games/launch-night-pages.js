// ── Launch Night: pager alerts ──────────────────────────────────
// Short problems that pop up in the middle of a shift. Only the Detective
// can read the alert, and only the Builder has the buttons that fix it.
//   alert – what the Detective sees     fix – the right button
//   why   – shown to both afterwards

module.exports = [
  { id: 'cert', alert: 'Browsers warn: “Your connection is not private.” Something expired at midnight.', fix: 'Renew the TLS certificate', why: 'TLS certificates expire. Most teams renew them automatically.' },
  { id: 'disk', alert: 'web-1 says “no space left on device”. One folder holds 400 GB of old text files.', fix: 'Delete old logs', why: 'Logs grow forever unless you rotate them and drop old ones.' },
  { id: 'rollback', alert: 'Errors started two minutes after today\'s release went out.', fix: 'Roll back the release', why: 'Go back to the last good version first. Find the bug afterwards.' },
  { id: 'index', alert: 'One search reads 40 million rows to find 10 songs.', fix: 'Add a database index', why: 'An index is like one at the back of a book: jump to the page instead of reading all of it.' },
  { id: 'nplus', alert: 'Opening one playlist runs 201 tiny database queries.', fix: 'Fetch the songs in one query', why: 'This is the N+1 problem: one query for the list, then one more for every item.' },
  { id: 'push', alert: 'Phones ask “any new messages?” every second. The answer is almost always no.', fix: 'Push updates over WebSockets', why: 'With an open connection the server speaks only when there is news.' },
  { id: 'pages', alert: 'Somebody\'s app asks for all 2 million songs in a single request.', fix: 'Return results in pages', why: 'Pagination keeps every answer small, whatever is asked.' },
  { id: 'gzip', alert: 'Every screen downloads 4 MB of plain text.', fix: 'Turn on compression', why: 'Text usually shrinks by about 80% with gzip or Brotli.' },
  { id: 'backup', alert: 'A test script just deleted the whole playlists table. The copies deleted it too.', fix: 'Restore from backup', why: 'Replicas repeat mistakes instantly. Only a backup goes back in time.' },
  { id: 'jitter', alert: 'After a short blip, every phone retries at exactly the same second.', fix: 'Add a random wait to retries', why: 'Random waits, called jitter, spread the crowd out.' },
  { id: 'clock', alert: 'Logins fail on one server only. It thinks it is seven minutes later than the others.', fix: 'Sync the server clock', why: 'Login tokens have start and end times, so machines must agree on the time.' },
  { id: 'inject', alert: 'Someone typed this in the login box: \' OR 1=1 --', fix: 'Use parameterised queries', why: 'That is SQL injection. Never glue user text into a query.' },
  { id: 'flag', alert: 'The new lyrics screen crashes for the 5% of people who have it.', fix: 'Switch off the feature flag', why: 'Feature flags turn one feature off without a new release.' },
  { id: 'trace', alert: 'A request is slow somewhere across six services. Nobody knows where.', fix: 'Follow it with tracing', why: 'A trace follows one request through every service and times each step.' },
  { id: 'pool', alert: 'The database is bored at 10%, yet servers wait in line for a connection to it.', fix: 'Raise the connection pool limit', why: 'Servers share a fixed pool of open connections. Too few and they wait for nothing.' },
  { id: 'password', alert: 'An admin password was pasted into the public help forum.', fix: 'Change the password now', why: 'Treat a leaked secret as stolen. Replace it first, then delete the post.' }
];
