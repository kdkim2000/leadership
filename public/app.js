import { route, start } from './lib/router.js';
import { render as home } from './views/home.js';
import { render as members } from './views/members.js';
import { render as memberDetail } from './views/member-detail.js';
import { render as brief } from './views/brief.js';
import { render as record } from './views/record.js';
import { render as settings } from './views/settings.js';

route('/', home);
route('/members', members);
route('/member/:id', memberDetail);
route('/brief/:id', brief);
route('/record/:memberId', record);
route('/settings', settings);

start();
