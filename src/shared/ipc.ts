/** IPC channel names. invoke/handle only, plus two main→renderer event channels. */
export const IPC = {
  // window
  windowMinimize: 'window:minimize',
  windowMaximize: 'window:maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:isMaximized',
  windowMaximizedChanged: 'window:maximizedChanged', // event

  // files
  openFiles: 'files:open',
  pickFolder: 'files:pickFolder',
  probe: 'files:probe',
  reveal: 'files:reveal',
  openPath: 'files:openPath',
  readText: 'files:readText',
  docxHtml: 'files:docxHtml',

  // pdf rendering (data URLs over IPC)
  pdfRender: 'pdf:render',
  pdfThumbs: 'pdf:thumbs',

  // jobs
  jobRun: 'job:run',
  jobCancel: 'job:cancel',
  jobSave: 'job:save',
  jobDiscard: 'job:discard',
  jobProgress: 'job:progress', // event

  // settings / engines / logs
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  engines: 'engines:get',
  enginesLocate: 'engines:locate',
  logs: 'logs:get',
  logAppend: 'logs:append', // event
  appInfo: 'app:info'
} as const
