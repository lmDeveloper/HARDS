#!/usr/bin/env python3
"""
LAN Multiplayer + Static Asset Server for 魔法学院决斗 (Hogwarts vs Beauxbatons)
Serves static files on http://0.0.0.0:8765 and WebSocket PVP rooms on /ws
"""
import asyncio
import json
import os
import random
from aiohttp import web, WSMsgType

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOMS = {}  # code -> { 'host': ws, 'guest': ws, 'hostFaction': str, 'guestFaction': str, 'seed': int }


def gen_room_code():
    for _ in range(100):
        code = str(random.randint(1000, 9999))
        if code not in ROOMS:
            return code
    return str(random.randint(10000, 99999))


async def safe_send(ws, payload):
    if ws and not ws.closed:
        try:
            await ws.send_json(payload)
        except Exception:
            pass


async def ws_handler(request):
    ws = web.WebSocketResponse(heartbeat=20)
    await ws.prepare(request)

    my_room = None
    my_role = None

    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            try:
                data = json.loads(msg.data)
            except Exception:
                continue

            mtype = data.get('type')

            if mtype == 'create_room':
                faction = data.get('faction', 'hogwarts')
                if faction not in ('hogwarts', 'beauxbatons'):
                    faction = 'hogwarts'
                code = gen_room_code()
                guest_faction = 'beauxbatons' if faction == 'hogwarts' else 'hogwarts'
                ROOMS[code] = {
                    'host': ws,
                    'guest': None,
                    'hostFaction': faction,
                    'guestFaction': guest_faction,
                    'seed': random.randint(1, 2147483640)
                }
                my_room = code
                my_role = 'host'
                await safe_send(ws, {
                    'type': 'room_created',
                    'code': code,
                    'faction': faction
                })

            elif mtype == 'join_room':
                code = str(data.get('code', '')).strip()
                room = ROOMS.get(code)
                if not room:
                    await safe_send(ws, {'type': 'error', 'message': f'房间 {code} 不存在，请检查房间号！'})
                    continue
                if room['guest'] is not None:
                    await safe_send(ws, {'type': 'error', 'message': f'房间 {code} 已满！'})
                    continue

                room['guest'] = ws
                my_room = code
                my_role = 'guest'

                # Notify both players to start synchronized PVP match
                await safe_send(room['host'], {
                    'type': 'match_start',
                    'code': code,
                    'role': 'host',
                    'yourFaction': room['hostFaction'],
                    'enemyFaction': room['guestFaction'],
                    'seed': room['seed']
                })
                await safe_send(room['guest'], {
                    'type': 'match_start',
                    'code': code,
                    'role': 'guest',
                    'yourFaction': room['guestFaction'],
                    'enemyFaction': room['hostFaction'],
                    'seed': room['seed']
                })

            elif mtype == 'action':
                if not my_room or my_room not in ROOMS:
                    continue
                room = ROOMS[my_room]
                peer = room['guest'] if my_role == 'host' else room['host']
                await safe_send(peer, {
                    'type': 'peer_action',
                    'action': data.get('action'),
                    'payload': data.get('payload', {})
                })

            elif mtype == 'rematch':
                if not my_room or my_room not in ROOMS:
                    continue
                room = ROOMS[my_room]
                room['seed'] = random.randint(1, 2147483640)
                await safe_send(room['host'], {
                    'type': 'match_start',
                    'code': my_room,
                    'role': 'host',
                    'yourFaction': room['hostFaction'],
                    'enemyFaction': room['guestFaction'],
                    'seed': room['seed']
                })
                await safe_send(room['guest'], {
                    'type': 'match_start',
                    'code': my_room,
                    'role': 'guest',
                    'yourFaction': room['guestFaction'],
                    'enemyFaction': room['hostFaction'],
                    'seed': room['seed']
                })

    finally:
        if my_room and my_room in ROOMS:
            room = ROOMS[my_room]
            peer = room['guest'] if my_role == 'host' else room['host']
            await safe_send(peer, {'type': 'peer_left', 'message': '对方已离开房间。'})
            del ROOMS[my_room]

    return ws


async def index_handler(request):
    return web.FileResponse(os.path.join(BASE_DIR, 'index.html'))


def create_app():
    app = web.Application()
    app.router.add_get('/ws', ws_handler)
    app.router.add_get('/', index_handler)
    app.router.add_static('/', path=BASE_DIR, show_index=False)
    return app


if __name__ == '__main__':
    port = int(os.environ.get('PORT', '8765'))
    print(f"Wizard Duel LAN Server (HTTP + WebSocket PVP) running on http://0.0.0.0:{port}")
    web.run_app(create_app(), host='0.0.0.0', port=port, print=None)
