/**
 * Tools module exports
 */

export {
  createToolRegistry,
  defineTool,
  type ToolRegistry,
  type ToolHandler,
  type RegisteredTool,
  type ToolParameter,
} from "./registry.js";

export {
  registerBuiltinTools,
  readFileTool,
  readFileHandler,
  writeFileTool,
  writeFileHandler,
  listDirTool,
  listDirHandler,
  shellTool,
  createShellHandler,
  webSearchTool,
  webSearchHandler,
  thinkTool,
  thinkHandler,
} from "./builtin.js";

export {
  registerVoiceTools,
  transcribeAudioTool,
  transcribeAudioHandler,
  synthesizeSpeechTool,
  synthesizeSpeechHandler,
  listVoicesTool,
  listVoicesHandler,
} from "./voice.js";

export {
  registerBrowserTools,
  browserFetchTool,
  browserFetchHandler,
  browserScreenshotTool,
  browserScreenshotHandler,
  browserClickTool,
  browserClickHandler,
} from "./browser.js";
