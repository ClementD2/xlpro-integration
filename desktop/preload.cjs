"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// No generic IPC, filesystem, SQL, shell or event object crosses this boundary.
contextBridge.exposeInMainWorld("XLProDesktop", Object.freeze({
  load: () => ipcRenderer.invoke("evaluation:load"),
  save: (snapshot, expectedRevision) => ipcRenderer.invoke("evaluation:save", { snapshot, expectedRevision }),
  restore: () => ipcRenderer.invoke("evaluation:restore"),
  exportBackup: expectedRevision => ipcRenderer.invoke("evaluation:export-backup", { expectedRevision }),
  importBackup: expectedRevision => ipcRenderer.invoke("evaluation:import-backup", { expectedRevision }),
  inspectDashboard: expectedRevision => ipcRenderer.invoke("evaluation:inspect-dashboard", { expectedRevision }),
  dashboardMerge: request => ipcRenderer.invoke("evaluation:dashboard-merge", request),
  assistant: request => ipcRenderer.invoke("evaluation:assistant", request),
  readCalendar: () => ipcRenderer.invoke("evaluation:calendar-file"),
  copyText: text => ipcRenderer.invoke("evaluation:copy-text", { text }),
  confirmClose: () => ipcRenderer.send("evaluation:close-ready")
}));
