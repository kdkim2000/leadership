// Single place to register route modules. Each module exports register(router, deps).
// Later tasks: import the module and add it to this list.
import * as members from './members.js';
import * as settings from './settings.js';
import * as meetings from './meetings.js';

export const routeModules = [members, settings, meetings];
