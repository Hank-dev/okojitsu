// Cloudflare entry point. workerd treats every named export of the entry
// module as a handler, so only the default export is re-exported here.
export { default } from './worker'
