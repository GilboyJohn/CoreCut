// SPDX-License-Identifier: AGPL-3.0-or-later

//! Authenticated project transfers over one blocking TCP connection. The caller
//! sets socket timeouts and specifies how many bytes to expect for each object.
//! A TCP hangup is never evidence that the last object arrived in full.

use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::ops::Range;

use snow::{Builder, TransportState};

const PROTOCOL: &str = "Noise_NNpsk0_25519_ChaChaPoly_BLAKE2s";
const PROLOGUE: &[u8] = b"CoreCut project sync v1";
const TAG: usize = 16;
const MAX_DATA: usize = 32 * 1024;
const MAX_RECORD: usize = MAX_DATA + TAG;
const HEADER: usize = 2;
const _: () = assert!(MAX_RECORD <= u16::MAX as usize);

/// Join with the 32 random bytes from the invitation.
pub(crate) fn connect(socket: TcpStream, key: &[u8; 32]) -> io::Result<Channel> {
    handshake(socket, key, true)
}

/// Require proof of the invitation on this connection before serving a project.
pub(crate) fn accept(socket: TcpStream, key: &[u8; 32]) -> io::Result<Channel> {
    handshake(socket, key, false)
}

fn authentication_failed(_: snow::Error) -> io::Error {
    io::Error::new(
        io::ErrorKind::PermissionDenied,
        "CoreCut sync authentication failed",
    )
}

fn handshake(mut socket: TcpStream, key: &[u8; 32], initiator: bool) -> io::Result<Channel> {
    let builder = Builder::new(PROTOCOL.parse().map_err(authentication_failed)?)
        .prologue(PROLOGUE)
        .and_then(|builder| builder.psk(0, key))
        .map_err(authentication_failed)?;
    let mut state = if initiator {
        builder.build_initiator()
    } else {
        builder.build_responder()
    }
    .map_err(authentication_failed)?;

    // Each NNpsk0 flight is one ephemeral public key and an authenticated
    // empty payload. No peer-supplied lengths or project data at this stage.
    let mut message = [0; 32 + TAG];
    while !state.is_handshake_finished() {
        if state.is_my_turn() {
            let n = state
                .write_message(&[], &mut message)
                .map_err(authentication_failed)?;
            socket.write_all(&message[..n])?;
        } else {
            socket.read_exact(&mut message)?;
            state
                .read_message(&message, &mut [])
                .map_err(authentication_failed)?;
        }
    }
    let mut noise = state.into_transport_mode().map_err(authentication_failed)?;

    // A recorded first flight can be replayed. Wait for an empty transport
    // message bound to the responder's fresh ephemeral key before accepting.
    let mut confirmation = [0; TAG];
    if initiator {
        let n = noise
            .write_message(&[], &mut confirmation)
            .map_err(authentication_failed)?;
        socket.write_all(&confirmation[..n])?;
    } else {
        socket.read_exact(&mut confirmation)?;
        noise
            .read_message(&confirmation, &mut [])
            .map_err(authentication_failed)?;
    }
    Ok(Channel {
        socket,
        noise,
        frame: vec![0; HEADER + MAX_RECORD],
        plaintext: vec![0; MAX_DATA],
        unread: 0..0,
        failed: false,
    })
}

/// A byte stream with independently authenticated, length-prefixed records.
/// Read and write share scratch space. Unconsumed plaintext stays separate.
pub(crate) struct Channel {
    socket: TcpStream,
    noise: TransportState,
    frame: Vec<u8>,
    plaintext: Vec<u8>,
    unread: Range<usize>,
    failed: bool,
}

impl Channel {
    // An error may leave part of a record on the wire or advance a Noise
    // counter. Retrying on the same connection would lose record boundaries.
    fn transfer<T>(&mut self, operation: impl FnOnce(&mut Self) -> io::Result<T>) -> io::Result<T> {
        if self.failed {
            return Err(io::ErrorKind::BrokenPipe.into());
        }
        let result = operation(self);
        if result.is_err() {
            self.failed = true;
            let _ = self.socket.shutdown(Shutdown::Both);
        }
        result
    }

    fn receive(&mut self) -> io::Result<()> {
        let mut header = [0; HEADER];
        self.socket.read_exact(&mut header)?;
        let size = usize::from(u16::from_be_bytes(header));
        if size <= TAG || size > MAX_RECORD {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "Invalid sync record length",
            ));
        }
        let ciphertext = &mut self.frame[..size];
        self.socket.read_exact(ciphertext)?;
        let n = self
            .noise
            .read_message(ciphertext, &mut self.plaintext)
            .map_err(|_| {
                io::Error::new(
                    io::ErrorKind::InvalidData,
                    "Could not authenticate sync record",
                )
            })?;
        self.unread = 0..n;
        Ok(())
    }
}

impl Read for Channel {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if buf.is_empty() {
            return Ok(0);
        }
        self.transfer(|channel| {
            if channel.unread.is_empty() {
                channel.receive()?;
            }
            let n = channel.unread.len().min(buf.len());
            let start = channel.unread.start;
            buf[..n].copy_from_slice(&channel.plaintext[start..start + n]);
            channel.unread.start += n;
            Ok(n)
        })
    }
}

impl Write for Channel {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        if buf.is_empty() {
            return Ok(0);
        }
        self.transfer(|channel| {
            let n = buf.len().min(MAX_DATA);
            let size = channel
                .noise
                .write_message(&buf[..n], &mut channel.frame[HEADER..])
                .map_err(|_| io::Error::other("Could not encrypt sync record"))?;
            channel.frame[..HEADER].copy_from_slice(&(size as u16).to_be_bytes());
            channel.socket.write_all(&channel.frame[..HEADER + size])?;
            Ok(n)
        })
    }

    fn flush(&mut self) -> io::Result<()> {
        self.transfer(|channel| channel.socket.flush())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{Ipv4Addr, TcpListener};
    use std::thread;
    use std::time::Duration;

    const KEY: [u8; 32] = [7; 32];

    fn sockets() -> (TcpStream, TcpStream) {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (server, _) = listener.accept().unwrap();
        for socket in [&client, &server] {
            let timeout = Some(Duration::from_secs(5));
            socket.set_read_timeout(timeout).unwrap();
            socket.set_write_timeout(timeout).unwrap();
        }
        (client, server)
    }

    fn channels() -> (Channel, Channel) {
        let (client, server) = sockets();
        let host = thread::spawn(move || accept(server, &KEY).unwrap());
        (connect(client, &KEY).unwrap(), host.join().unwrap())
    }

    #[test]
    fn wrong_invitation_fails_on_both_ends() {
        let (client, server) = sockets();
        let host = thread::spawn(move || accept(server, &KEY));
        assert!(connect(client, &[8; 32]).is_err());
        assert!(
            matches!(host.join().unwrap(), Err(e) if e.kind() == io::ErrorKind::PermissionDenied)
        );
    }

    #[test]
    fn first_flight_alone_does_not_grant_access() {
        let (mut client, server) = sockets();
        let host = thread::spawn(move || accept(server, &KEY));
        let mut initiator = Builder::new(PROTOCOL.parse().unwrap())
            .prologue(PROLOGUE)
            .unwrap()
            .psk(0, &KEY)
            .unwrap()
            .build_initiator()
            .unwrap();
        let mut flight = [0; 32 + TAG];
        initiator.write_message(&[], &mut flight).unwrap();
        client.write_all(&flight).unwrap();
        client.read_exact(&mut flight).unwrap();
        client.shutdown(Shutdown::Write).unwrap();
        assert!(matches!(host.join().unwrap(), Err(e) if e.kind() == io::ErrorKind::UnexpectedEof));
    }

    #[test]
    fn long_transfer_survives_small_reads_and_interleaved_replies() {
        let (mut client, mut host) = channels();
        let data: Vec<u8> = (0..MAX_DATA * 9 + 37).map(|i| (i % 251) as u8).collect();
        let mut received = vec![0; data.len()];
        thread::scope(|scope| {
            scope.spawn(|| {
                client.write_all(&data).unwrap();
                let mut reply = [0; 2];
                client.read_exact(&mut reply).unwrap();
                assert_eq!(&reply, b"ok");
            });
            assert_eq!(host.read(&mut []).unwrap(), 0);
            host.read_exact(&mut received[..1]).unwrap();
            host.write_all(b"ok").unwrap();
            for part in received[1..].chunks_mut(173) {
                host.read_exact(part).unwrap();
            }
        });
        assert_eq!(received, data);
    }

    #[test]
    fn damaged_record_releases_no_plaintext_and_ends_the_connection() {
        let (mut client, mut host) = channels();
        let mut record = [0; TAG + 3];
        client.noise.write_message(b"abc", &mut record).unwrap();
        record[0] ^= 1;
        client
            .socket
            .write_all(&(record.len() as u16).to_be_bytes())
            .unwrap();
        client.socket.write_all(&record).unwrap();
        let mut out = [99; 3];
        assert_eq!(
            host.read(&mut out).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
        assert_eq!(out, [99; 3]);
        assert_eq!(
            host.write(b"x").unwrap_err().kind(),
            io::ErrorKind::BrokenPipe
        );
    }

    #[test]
    fn invalid_length_is_rejected_before_reading_the_body() {
        for size in [0, TAG as u16, u16::MAX] {
            let (mut client, mut host) = channels();
            client.socket.write_all(&size.to_be_bytes()).unwrap();
            assert_eq!(
                host.read(&mut [0]).unwrap_err().kind(),
                io::ErrorKind::InvalidData
            );
        }
    }

    #[test]
    fn disconnect_cannot_finish_a_transfer() {
        for partial in [&[][..], &[0], &[0, 18, 1]] {
            let (mut client, mut host) = channels();
            client.socket.write_all(partial).unwrap();
            client.socket.shutdown(Shutdown::Write).unwrap();
            assert_eq!(
                host.read(&mut [0]).unwrap_err().kind(),
                io::ErrorKind::UnexpectedEof
            );
        }
    }
}
