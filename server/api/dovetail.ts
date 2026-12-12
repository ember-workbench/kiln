// The Dovetail rooms (GET /dovetail/ws and the SSE routes) as one Vercel function: the Node
// HTTP server of `nodeServer`, with the WebSocket upgrade (Dovetail ADR 0028). A WebSocket
// closes at `maxDuration`; the client connects again and loads its rooms.
import { nodeServer } from '@dovetail-ts/server'
import { startRooms } from '../src/start.ts'

export default nodeServer(await startRooms(), { path: '/dovetail' })
