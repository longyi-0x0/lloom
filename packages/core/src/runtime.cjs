const document = require("./document.cjs");
const objects = require("./objects.cjs");
const { resolveStateLayers } = require("./state.cjs");
const { proposePatch, revision } = require("./patch.cjs");
const { mergeEditedVisible } = require("./layer-edit.cjs");

const { icons } = require("./icons.cjs");
const { connectorPoints } = require("./connector.cjs");
const { readDesignProject } = require("./design-project.cjs");
module.exports = { ...document, ...objects, resolveStateLayers, proposePatch, revision, mergeEditedVisible, icons, connectorPoints, readDesignProject };
