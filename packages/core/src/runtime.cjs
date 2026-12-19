const document = require("./document.cjs");
const objects = require("./objects.cjs");
const { resolveStateId, resolveStateLayers } = require("./state.cjs");
const { resolveEvents } = require("./events.cjs");
const { proposePatch, revision } = require("./patch.cjs");
const { mergeEditedVisible } = require("./layer-edit.cjs");

const { icons } = require("./icons.cjs");
const { connectorPoints } = require("./connector.cjs");
const { layoutRegion, layoutInstance } = require("./coordinates.cjs");
module.exports = { ...document, ...objects, layoutRegion, layoutInstance, resolveStateId, resolveStateLayers, resolveEvents, proposePatch, revision, mergeEditedVisible, icons, connectorPoints };
