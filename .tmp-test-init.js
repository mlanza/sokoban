import _ from './libs/atomic_/core.js';
import * as l from './levels.js';
console.log('len', l.levels.length);
console.log('get0', _.get(l.levels, 0));
console.log('get1', _.get(l.levels, 1));
console.log('pipe0', _.pipe(_.get(l.levels, _))(0));
console.log('pipe1', _.pipe(_.get(l.levels, _))(1));
