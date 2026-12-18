#!/usr/bin/env python3
import asyncio
import subprocess
import websockets

RATE, CHANNELS, FORMAT, CHUNK = 22050, 1, "s16le", 4096


async def handle(ws, path):
    proc = subprocess.Popen(
        [
            "pacat",
            "--record",
            "--raw",
            f"--rate={RATE}",
            f"--channels={CHANNELS}",
            f"--format={FORMAT}",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    loop = asyncio.get_event_loop()
    try:
        while True:
            chunk = await loop.run_in_executor(None, proc.stdout.read, CHUNK)
            if not chunk:
                break
            await ws.send(chunk)
    except Exception:
        pass
    finally:
        proc.kill()


async def main():
    async with websockets.serve(handle, "0.0.0.0", 5050):
        await asyncio.Future()


asyncio.run(main())
