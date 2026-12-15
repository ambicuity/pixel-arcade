// Adapt the standalone game's three score requests to the arcade Worker.
// The bundle calls this only for rankings. Asset requests use native fetch.
async function blockFetch(path, options = {}) {
  const url = new URL(path, location.href);
  if (url.pathname === '/gameover') {
    return Response.json({});
  }
  const {fetchTop, submitScore} = await import('./leaderboard.mjs');
  if (url.pathname === '/submit') {
    const {username, score, tables, durationMs} = JSON.parse(options.body);
    const game = tables === 'fiveColor' ? 'fivecolor' : 'classic';
    const saved = await submitScore({game, username, score, durationMs});
    if (game === 'classic') {
      try { localStorage.setItem('px.classic', String(saved.best.score)); } catch {}
    }
    return Response.json(saved);
  }
  if (url.pathname !== '/scores') throw new Error('Unknown ranking path');
  const rows = ({entries}) => entries.map(({username, score, createdAt}) =>
    ({username, score, timestamp: new Date(createdAt).getTime()}));
  if (url.searchParams.get('tables') === 'fiveColor') {
    return Response.json({fiveColor: rows(await fetchTop('fivecolor', 10))});
  }
  const [weekly, allTime] = await Promise.all([
    fetchTop('classic', 10, 'weekly'), fetchTop('classic', 50)
  ]);
  // The original UI uses the monthly property for its short-period tab.
  return Response.json({monthly: rows(weekly), allTime: rows(allTime)});
}
