// Binary files bundled by the "Data" rule in wrangler.jsonc.
declare module "*.png" {
  const data: ArrayBuffer;
  export default data;
}
// Text files bundled by the "Text" rule.
declare module "*.md" {
  const text: string;
  export default text;
}
