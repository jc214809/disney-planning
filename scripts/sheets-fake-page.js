// Page-side fake of gapi and Google Identity Services (dev-only, injected by scripts/sheets-fake.js
// before the app's scripts run). Keeps an in-memory spreadsheet and logs every call, with its
// arguments, in order, so a refactor of sheets*.js can be compared before and after.
// The seed is `window.__FAKE_SEED` = { workbook, tabs: [{title, rows}], userinfo, tokenError, localStorage, fail }.
(() => {
  const seed = window.__FAKE_SEED;
  const calls = [];
  const fail = new Set(); // method names that reject, e.g. 'sheets.values.update'
  const fake = { calls, fail, delay: 0, tokenError: seed.tokenError || null, token: null, workbook: seed.workbook }; // delay: ms every API call waits, to catch a "Saving…" state
  let nextSheetId = 2000;
  let sheets = seed.tabs.map((t, i) => ({ sheetId: 1000 + i, title: t.title, rows: t.rows.map((r) => [...r]) }));

  for (const [k, v] of Object.entries(seed.localStorage || {})) localStorage.setItem(k, v);
  for (const method of seed.fail || []) fail.add(method);

  const log = (fn, args) => calls.push({ n: calls.length + 1, fn, args: JSON.parse(JSON.stringify(args)) });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const apiError = (message) => ({ result: { error: { message } } });

  // Wraps an implementation as a gapi method: logs, yields, rejects if marked failing, else {result}.
  const api = (name, impl) => async (args) => {
    log(name, [args]);
    await tick();
    if (fake.delay) await new Promise((resolve) => setTimeout(resolve, fake.delay));
    if (fail.has(name)) throw apiError('Fake API error: ' + name);
    return { result: impl(args) };
  };

  function parseRange(range) {
    const m = /^'((?:[^']|'')*)'!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(range);
    const sheet = m && sheets.find((s) => s.title === m[1].replace(/''/g, "'"));
    if (!sheet) throw apiError('Unable to parse range: ' + range);
    return { sheet, first: Number(m[3]), last: m[5] ? Number(m[5]) : Number(m[3]) };
  }

  function readRows(range) {
    const { sheet, first, last } = parseRange(range);
    const out = sheet.rows.slice(first - 1, last).map((r) => r || []);
    while (out.length && out[out.length - 1].length === 0) out.pop();
    return out.length ? { values: out } : {};
  }

  const titleTaken = (title) => sheets.some((s) => s.title === title);
  const duplicateError = (title) => apiError(`A sheet with the name "${title}" already exists. Please enter another name.`);

  const batchRequest = {
    addSheet({ properties }) {
      if (titleTaken(properties.title)) throw duplicateError(properties.title);
      sheets.push({ sheetId: nextSheetId++, title: properties.title, rows: [] });
    },
    updateSheetProperties({ properties }) {
      const sheet = sheets.find((s) => s.sheetId === properties.sheetId);
      if (!sheet) throw apiError('No sheet with id ' + properties.sheetId);
      if (properties.title !== sheet.title && titleTaken(properties.title)) throw duplicateError(properties.title);
      sheet.title = properties.title;
    },
    deleteSheet({ sheetId }) {
      if (sheets.length === 1) throw apiError("You can't remove all the sheets in a document.");
      sheets = sheets.filter((s) => s.sheetId !== sheetId);
    },
  };

  const spreadsheets = {
    create: api('sheets.create', () => {
      sheets = [{ sheetId: 0, title: 'Sheet1', rows: [] }];
      fake.workbook = true;
      return { spreadsheetId: 'fake-spreadsheet-id' };
    }),
    get: api('sheets.get', () => ({ sheets: sheets.map((s, index) => ({ properties: { sheetId: s.sheetId, title: s.title, index } })) })),
    batchUpdate: api('sheets.batchUpdate', ({ resource }) => {
      for (const req of resource.requests) {
        const [kind] = Object.keys(req);
        batchRequest[kind](req[kind]);
      }
      return {};
    }),
    values: {
      get: api('sheets.values.get', ({ range }) => readRows(range)),
      batchGet: api('sheets.values.batchGet', ({ ranges }) => ({ valueRanges: ranges.map(readRows) })),
      update: api('sheets.values.update', ({ range, resource }) => {
        const { sheet, first } = parseRange(range);
        sheet.rows.splice(first - 1, resource.values.length, ...resource.values.map((r) => [...r]));
        return { updatedRows: resource.values.length };
      }),
      clear: api('sheets.values.clear', ({ range }) => {
        const { sheet, first, last } = parseRange(range);
        sheet.rows.splice(first - 1, last - first + 1);
        return {};
      }),
    },
  };

  window.gapi = {
    load(name, cb) { log('gapi.load', [name]); setTimeout(cb, 0); },
    client: {
      init: async (args) => { log('client.init', [args]); },
      setToken(t) { log('client.setToken', [t]); fake.token = t; },
      getToken: () => fake.token,
      drive: { files: { list: api('drive.files.list', () => ({ files: fake.workbook ? [{ id: 'fake-spreadsheet-id', name: 'Disney Trip Planner' }] : [] })) } },
      sheets: { spreadsheets },
    },
  };

  window.google = {
    accounts: {
      oauth2: {
        initTokenClient(cfg) {
          log('initTokenClient', [{ client_id: cfg.client_id, scope: cfg.scope }]);
          const client = {
            callback: cfg.callback,
            requestAccessToken(opts) {
              log('requestAccessToken', [opts]);
              setTimeout(() => {
                if (fake.tokenError) { client.callback({ error: fake.tokenError }); return; }
                fake.token = { access_token: 'fake-access-token' };
                client.callback({ access_token: 'fake-access-token' });
              }, 0);
            },
          };
          return client;
        },
        revoke(token, cb) { log('revoke', [token]); cb(); },
      },
    },
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = (url, opts) => {
    if (!String(url).includes('googleapis.com/oauth2/v3/userinfo')) return realFetch(url, opts);
    log('fetch.userinfo', [url, opts]);
    return Promise.resolve(new Response(JSON.stringify(seed.userinfo)));
  };

  fake.dropTab = (title) => { sheets = sheets.filter((s) => s.title !== title); }; // simulates a tab deleted elsewhere
  fake.snapshot = () => ({ calls, spreadsheet: sheets.map((s) => ({ sheetId: s.sheetId, title: s.title, rows: s.rows })) });
  window.__fake = fake;
})();
