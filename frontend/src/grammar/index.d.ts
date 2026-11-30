declare module 'virtual:grammar-index' {
  const entries: import('./model').Entry[];
  export default entries;
}
declare module 'virtual:grammar-pattern-index' {
  const entries: import('./patterns/model').PatternIndex[];
  export default entries;
}
