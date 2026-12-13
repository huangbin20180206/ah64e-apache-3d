// 晨星走廊关卡数据出口；不加载 THREE、DOM 或浏览器。
'use strict';
const fs = require('fs');
const path = require('path');
const HOST = {};
new Function('HOST', fs.readFileSync(path.join(__dirname, '../../src/app/91-levels.js'), 'utf8'))(HOST);
process.stdout.write(JSON.stringify(HOST.levels.list));
