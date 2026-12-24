// Other people's words in the bot's comment: no pings, links, images or formatting. A zero-width space after "@" stops
// GitHub reading it as a mention.
export const plain = (s) => String(s).replace(/\s+/g, " ").replace(/[\\`*_{}[\]()<>#|~!]/g, "\\$&").replace(/@/g, "@\u200b").replace(/:\/\//g, ":\u200b//").replace(/\bwww\./gi, "www\u200b.");
