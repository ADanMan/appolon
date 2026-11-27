import {launch} from './server.js';
launch({path:':memory:',port:Number(process.env.PORT||3100),seedDemo:true,sandbox:true});
