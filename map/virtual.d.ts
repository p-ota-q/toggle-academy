// vite.config.ts が、教材の一覧から作るデータ
declare module 'virtual:lesson-map' {
  const data: import('./types.ts').MapData
  export default data
}
declare module 'virtual:lesson-details' {
  const data: import('./types.ts').Details[]
  export default data
}
