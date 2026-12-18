#!/usr/bin/env python3
"""
Minimal PTY → WebSocket bridge.

Protocol (ttyd-compatible, so the xterm.js frontend needs no changes):
  Server → Client:  '0' + raw_output_text
  Client → Server:  '0' + raw_input_text
  Client → Server:  '1' + JSON{"columns": N, "rows": N}   (resize)
"""
import asyncio
import fcntl
import json
import os
import pty
import struct
import subprocess
import termios
import websockets

HOST = '0.0.0.0'
PORT = 7080

PTY_RCFILE = '/tmp/.a2_pty_bashrc'

PTY_BASHRC_CONTENT = r"""# Interactive PTY shell defaults for A2Compute TerminalPane
[ -f /etc/bash.bashrc ] && . /etc/bash.bashrc
[ -f /root/.bashrc ] && . /root/.bashrc

export TERM=xterm-256color
export COLORTERM=truecolor
export CLICOLOR=1
export LESS='-R'
export GCC_COLORS='error=01;31:warning=01;35:note=01;36:caret=01;32:locus=01:quote=01'

# Populate LS_COLORS via dircolors when available, with a rich fallback palette
if command -v dircolors >/dev/null 2>&1; then
    eval "$(dircolors -b 2>/dev/null)" || true
fi
export LS_COLORS="${LS_COLORS:-di=01;34:ln=01;36:so=01;35:pi=33:ex=01;32:bd=01;33:cd=01;33:su=37;41:sg=30;43:tw=30;42:ow=34;42:*.tar=01;31:*.tgz=01;31:*.zip=01;31:*.gz=01;31:*.bz2=01;31:*.xz=01;31:*.jpg=01;35:*.jpeg=01;35:*.png=01;35:*.gif=01;35:*.mp4=01;35:*.py=00;33:*.sh=01;32:*.json=00;36:*.md=00;36}"

# Colorized CLI aliases
alias ls='ls --color=auto'
alias ll='ls -alFh --color=auto'
alias la='ls -A --color=auto'
alias l='ls -CF --color=auto'
alias grep='grep --color=auto'
alias egrep='grep -E --color=auto'
alias fgrep='grep -F --color=auto'
if diff --color=auto /dev/null /dev/null >/dev/null 2>&1; then
    alias diff='diff --color=auto'
fi
if command -v ip >/dev/null 2>&1 && ip -color=auto link >/dev/null 2>&1; then
    alias ip='ip -color=auto'
fi

# Crisp colorized root prompt (bold green user@host, bold blue cwd)
PS1='\[\e[01;32m\]\u@\h\[\e[0m\]:\[\e[01;34m\]\w\[\e[0m\]# '
"""

SHELL_ENV = {
    'TERM':      'xterm-256color',
    'COLORTERM': 'truecolor',
    'CLICOLOR':  '1',
    'LANG':      'en_US.UTF-8',
    'LC_ALL':    'en_US.UTF-8',
    'HOME':      '/root',
    'USER':      'root',
    'LOGNAME':   'root',
    'PATH':      '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    'PS1':       r'\[\e[01;32m\]\u@\h\[\e[0m\]:\[\e[01;34m\]\w\[\e[0m\]# ',
}


def _ensure_rcfile():
    """Ensure the interactive colorized bash rcfile exists."""
    try:
        with open(PTY_RCFILE, 'w', encoding='utf-8') as f:
            f.write(PTY_BASHRC_CONTENT)
    except OSError:
        pass


def _resize(fd, cols, rows):
    """Set PTY window size."""
    try:
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
    except OSError:
        pass


async def handle(ws, _path=None):
    """One WebSocket connection = one bash session."""
    _ensure_rcfile()
    master, slave = pty.openpty()

    def _setup_child():
        # Become a new session leader so the PTY slave can be our
        # controlling terminal.  Without this the line discipline never
        # converts ^C / ^Z / ^\ to SIGINT / SIGTSTP / SIGQUIT.
        os.setsid()
        # Make the slave fd the controlling terminal of this new session.
        fcntl.ioctl(0, termios.TIOCSCTTY, 0)  # fd 0 = slave (stdin)

    proc = subprocess.Popen(
        ['bash', '--rcfile', PTY_RCFILE, '-i'],
        stdin=slave, stdout=slave, stderr=slave,
        close_fds=True,
        env=SHELL_ENV,
        preexec_fn=_setup_child,
    )
    os.close(slave)

    # Make the master PTY fd non-blocking so asyncio can poll it
    flags = fcntl.fcntl(master, fcntl.F_GETFL)
    fcntl.fcntl(master, fcntl.F_SETFL, flags | os.O_NONBLOCK)

    loop    = asyncio.get_event_loop()
    out_q   = asyncio.Queue()

    def _pty_readable():
        try:
            data = os.read(master, 4096)
            loop.call_soon_threadsafe(out_q.put_nowait, data)
        except OSError:
            loop.call_soon_threadsafe(out_q.put_nowait, None)

    loop.add_reader(master, _pty_readable)

    async def pty_to_ws():
        while True:
            chunk = await out_q.get()
            if chunk is None:
                break
            try:
                await ws.send('0' + chunk.decode('utf-8', errors='replace'))
            except Exception:
                break

    async def ws_to_pty():
        try:
            async for msg in ws:
                if not msg:
                    continue
                if isinstance(msg, bytes):
                    msg = msg.decode('utf-8', errors='replace')
                mtype   = msg[0]
                payload = msg[1:]
                if mtype == '0':
                    try:
                        os.write(master, payload.encode('utf-8'))
                    except OSError:
                        break
                elif mtype == '1':
                    try:
                        d = json.loads(payload)
                        _resize(master, int(d.get('columns', 80)), int(d.get('rows', 24)))
                    except Exception:
                        pass
        except Exception:
            pass

    pty_task = asyncio.create_task(pty_to_ws())
    ws_task = asyncio.create_task(ws_to_pty())

    try:
        done, pending = await asyncio.wait(
            [pty_task, ws_task],
            return_when=asyncio.FIRST_COMPLETED
        )
        for task in pending:
            task.cancel()
    finally:
        loop.remove_reader(master)
        proc.terminate()
        try:
            os.close(master)
        except OSError:
            pass


async def main():
    _ensure_rcfile()
    # websockets 10.x / 11.x compatible
    # origins=None  → accept WebSocket connections from any Origin header
    try:
        server = await websockets.serve(
            handle, HOST, PORT,
            subprotocols=['tty'],
            origins=None,
        )
    except TypeError:
        # Older websockets builds don't take origins= — just skip it
        server = await websockets.serve(
            handle, HOST, PORT,
            subprotocols=['tty'],
        )

    print(f'PTY WebSocket server listening on ws://{HOST}:{PORT}', flush=True)
    await server.wait_closed()


asyncio.run(main())
