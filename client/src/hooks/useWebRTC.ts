import { useCallback, useEffect, useRef, useState } from 'react';
import type { IceServerConfig, RoomMember, WebRtcSignalPayload } from '@shared/types';
import type { TypedClientSocket } from '../lib/socket';
import { useToast } from '../context/ToastContext';

export interface RemotePeerStream {
  socketId: string;
  stream: MediaStream;
  volume: number;
  speaking: boolean;
}

const DEFAULT_ICE: IceServerConfig[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export function useWebRTC(
  socketRef: React.RefObject<TypedClientSocket | null>,
  selfSocketId: string,
  members: RoomMember[],
  joined: boolean
) {
  const { pushToast } = useToast();
  const [iceServers, setIceServers] = useState<IceServerConfig[]>(DEFAULT_ICE);

  // Voice & Video call state
  const [inCall, setInCall] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [pttEnabled, setPttEnabled] = useState(false);
  const [localCallStream, setLocalCallStream] = useState<MediaStream | null>(null);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeerStream>>({});

  // Screen share state
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [activeSharerId, setActiveSharerId] = useState<string | null>(null);

  const callPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const screenPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localCallStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const inCallRef = useRef(false);
  const iceServersRef = useRef<IceServerConfig[]>(DEFAULT_ICE);

  localCallStreamRef.current = localCallStream;
  localScreenStreamRef.current = localScreenStream;
  inCallRef.current = inCall;
  iceServersRef.current = iceServers;

  // Fetch configured STUN/TURN servers from backend
  useEffect(() => {
    fetch('/api/webrtc-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.iceServers?.length) {
          setIceServers(data.iceServers);
        }
      })
      .catch(() => null);
  }, []);

  const closePeer = useCallback((map: Map<string, RTCPeerConnection>, targetId: string) => {
    const pc = map.get(targetId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      map.delete(targetId);
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetSocketId: string, channel: 'call' | 'screen'): RTCPeerConnection => {
      const map = channel === 'call' ? callPcsRef.current : screenPcsRef.current;
      closePeer(map, targetSocketId);

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      map.set(targetSocketId, pc);

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socketRef.current?.emit('webrtc:signal', {
            targetSocketId,
            channel,
            candidate: ev.candidate.toJSON()
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0];
        if (!stream) return;
        if (channel === 'call') {
          setRemotePeers((prev) => ({
            ...prev,
            [targetSocketId]: {
              socketId: targetSocketId,
              stream,
              volume: prev[targetSocketId]?.volume ?? 1,
              speaking: false
            }
          }));
        } else {
          setRemoteScreenStream(stream);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (channel === 'call') {
            setRemotePeers((prev) => {
              const next = { ...prev };
              delete next[targetSocketId];
              return next;
            });
          }
        }
      };

      if (channel === 'call' && localCallStreamRef.current) {
        for (const track of localCallStreamRef.current.getTracks()) {
          pc.addTrack(track, localCallStreamRef.current);
        }
      }

      if (channel === 'screen' && localScreenStreamRef.current) {
        for (const track of localScreenStreamRef.current.getTracks()) {
          pc.addTrack(track, localScreenStreamRef.current);
        }
      }

      return pc;
    },
    [closePeer, socketRef]
  );

  // Signaling listener
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !joined) return;

    const onSignal = async (payload: WebRtcSignalPayload) => {
      const fromId = payload.fromSocketId;
      if (!fromId) return;
      const map = payload.channel === 'call' ? callPcsRef.current : screenPcsRef.current;

      try {
        if (payload.description) {
          if (payload.channel === 'call' && !inCallRef.current) return;
          let pc = map.get(fromId);
          if (!pc || payload.description.type === 'offer') {
            pc = createPeerConnection(fromId, payload.channel);
          }
          await pc.setRemoteDescription(new RTCSessionDescription(payload.description));
          if (payload.description.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('webrtc:signal', {
              targetSocketId: fromId,
              channel: payload.channel,
              description: pc.localDescription ? { type: pc.localDescription.type, sdp: pc.localDescription.sdp } : undefined
            });
          }
        } else if (payload.candidate) {
          const pc = map.get(fromId);
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          }
        }
      } catch (err) {
        console.warn('[WebRTC] signaling error:', err);
      }
    };

    const onScreenStarted = ({ sharerSocketId }: { sharerSocketId: string }) => {
      setActiveSharerId(sharerSocketId);
    };

    const onScreenStopped = ({ sharerSocketId }: { sharerSocketId: string }) => {
      closePeer(screenPcsRef.current, sharerSocketId);
      setActiveSharerId((prev) => (prev === sharerSocketId ? null : prev));
      setRemoteScreenStream(null);
    };

    socket.on('webrtc:signal', onSignal);
    socket.on('webrtc:screen-started', onScreenStarted);
    socket.on('webrtc:screen-stopped', onScreenStopped);

    return () => {
      socket.off('webrtc:signal', onSignal);
      socket.off('webrtc:screen-started', onScreenStarted);
      socket.off('webrtc:screen-stopped', onScreenStopped);
    };
  }, [socketRef, joined, createPeerConnection, closePeer]);

  // Connect to new peers who join the voice/video call (deterministic polite initiator: higher socketId initiates)
  useEffect(() => {
    if (!inCall || !selfSocketId) return;
    const peersInCall = members.filter((m) => m.socketId !== selfSocketId && m.voiceState.inCall);
    const activeIds = new Set(peersInCall.map((p) => p.socketId));

    // Clean up departed peers
    for (const peerId of Array.from(callPcsRef.current.keys())) {
      if (!activeIds.has(peerId)) {
        closePeer(callPcsRef.current, peerId);
        setRemotePeers((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      }
    }

    // Initiate offers to peers where selfSocketId > peer.socketId
    for (const peer of peersInCall) {
      if (!callPcsRef.current.has(peer.socketId) && selfSocketId > peer.socketId) {
        const pc = createPeerConnection(peer.socketId, 'call');
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription) {
              socketRef.current?.emit('webrtc:signal', {
                targetSocketId: peer.socketId,
                channel: 'call',
                description: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
              });
            }
          })
          .catch(() => null);
      }
    }
  }, [inCall, members, selfSocketId, createPeerConnection, closePeer, socketRef]);

  // When we are screen sharing, send stream offers to every other member in the room
  useEffect(() => {
    if (!isScreenSharing || !localScreenStream || !selfSocketId) return;
    const otherMembers = members.filter((m) => m.socketId !== selfSocketId);
    const activeIds = new Set(otherMembers.map((m) => m.socketId));

    for (const id of Array.from(screenPcsRef.current.keys())) {
      if (!activeIds.has(id)) closePeer(screenPcsRef.current, id);
    }

    for (const member of otherMembers) {
      if (!screenPcsRef.current.has(member.socketId)) {
        const pc = createPeerConnection(member.socketId, 'screen');
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription) {
              socketRef.current?.emit('webrtc:signal', {
                targetSocketId: member.socketId,
                channel: 'screen',
                description: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
              });
            }
          })
          .catch(() => null);
      }
    }
  }, [isScreenSharing, localScreenStream, members, selfSocketId, createPeerConnection, closePeer, socketRef]);

  // Audio speaking level detector for local mic
  useEffect(() => {
    if (!localCallStream || !micOn) {
      setLocalSpeaking(false);
      return;
    }
    const audioTracks = localCallStream.getAudioTracks();
    if (!audioTracks.length) return;

    let ctx: AudioContext | null = null;
    let rafId = 0;
    try {
      ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(localCallStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setLocalSpeaking(avg > 18);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // ignore audio analyser restrictions
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      void ctx?.close();
    };
  }, [localCallStream, micOn]);

  // Push-to-Talk (hold V when not typing in an input)
  useEffect(() => {
    if (!inCall || !pttEnabled || !localCallStream) return;

    const setMicTrack = (enabled: boolean) => {
      localCallStream.getAudioTracks().forEach((t) => {
        t.enabled = enabled;
      });
      setMicOn(enabled);
      socketRef.current?.emit('webrtc:voice-state', { micOn: enabled });
    };

    // Mute by default when PTT is enabled
    setMicTrack(false);

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.repeat) return;
      if (e.key.toLowerCase() === 'v') {
        setMicTrack(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'v') {
        setMicTrack(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [inCall, pttEnabled, localCallStream, socketRef]);

  const joinCall = useCallback(
    async (withVideo = false) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        pushToast('Bu tarayıcı mikrofon/kamera erişimini desteklemiyor.', 'error');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: withVideo ? { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24 } } : false
        });
        setLocalCallStream(stream);
        setInCall(true);
        setMicOn(true);
        setCamOn(withVideo);
        socketRef.current?.emit('webrtc:voice-state', { inCall: true, micOn: true, camOn: withVideo });
      } catch {
        pushToast('Mikrofon/kamera izni reddedildi veya cihaz bulunamadı.', 'error');
      }
    },
    [pushToast, socketRef]
  );

  const leaveCall = useCallback(() => {
    for (const id of Array.from(callPcsRef.current.keys())) {
      closePeer(callPcsRef.current, id);
    }
    localCallStreamRef.current?.getTracks().forEach((t) => t.stop());
    setLocalCallStream(null);
    setInCall(false);
    setCamOn(false);
    setMicOn(false);
    setPttEnabled(false);
    setRemotePeers({});
    socketRef.current?.emit('webrtc:voice-state', { inCall: false, micOn: false, camOn: false });
  }, [closePeer, socketRef]);

  const toggleMic = useCallback(() => {
    if (!localCallStreamRef.current) return;
    const next = !micOn;
    localCallStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicOn(next);
    socketRef.current?.emit('webrtc:voice-state', { micOn: next });
  }, [micOn, socketRef]);

  const toggleCam = useCallback(async () => {
    if (!localCallStreamRef.current) return;
    if (camOn) {
      localCallStreamRef.current.getVideoTracks().forEach((t) => {
        t.stop();
        localCallStreamRef.current?.removeTrack(t);
      });
      setCamOn(false);
      socketRef.current?.emit('webrtc:voice-state', { camOn: false });
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24 } }
      });
      const videoTrack = camStream.getVideoTracks()[0];
      if (!videoTrack) return;
      localCallStreamRef.current.addTrack(videoTrack);

      // Renegotiate with active call peers
      for (const [peerId, pc] of callPcsRef.current.entries()) {
        pc.addTrack(videoTrack, localCallStreamRef.current);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          socketRef.current?.emit('webrtc:signal', {
            targetSocketId: peerId,
            channel: 'call',
            description: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
          });
        }
      }
      setCamOn(true);
      socketRef.current?.emit('webrtc:voice-state', { camOn: true });
    } catch {
      pushToast('Kamera açılamadı.', 'error');
    }
  }, [camOn, pushToast, socketRef]);

  const setPeerVolume = useCallback((peerSocketId: string, volume: number) => {
    setRemotePeers((prev) => {
      const target = prev[peerSocketId];
      if (!target) return prev;
      return {
        ...prev,
        [peerSocketId]: { ...target, volume }
      };
    });
  }, []);

  const stopScreenShare = useCallback(() => {
    for (const id of Array.from(screenPcsRef.current.keys())) {
      closePeer(screenPcsRef.current, id);
    }
    localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    setLocalScreenStream(null);
    setIsScreenSharing(false);
    setActiveSharerId(null);
    socketRef.current?.emit('webrtc:screen-stop');
  }, [closePeer, socketRef]);

  const startScreenShare = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      pushToast('Bu tarayıcı ekran/sekme paylaşımını desteklemiyor.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: true
      });
      const label = stream.getVideoTracks()[0]?.label || 'Ekran Paylaşımı';
      stream.getVideoTracks()[0].onended = () => {
        stopScreenShare();
      };
      setLocalScreenStream(stream);
      setIsScreenSharing(true);
      setActiveSharerId(selfSocketId);
      socketRef.current?.emit('webrtc:screen-start', label);
    } catch {
      // User cancelled share picker
    }
  }, [pushToast, selfSocketId, socketRef, stopScreenShare]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      for (const id of Array.from(callPcsRef.current.keys())) closePeer(callPcsRef.current, id);
      for (const id of Array.from(screenPcsRef.current.keys())) closePeer(screenPcsRef.current, id);
      localCallStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [closePeer]);

  return {
    inCall,
    micOn,
    camOn,
    pttEnabled,
    setPttEnabled,
    localCallStream,
    localSpeaking,
    remotePeers,
    isScreenSharing,
    localScreenStream,
    remoteScreenStream,
    activeSharerId,
    joinCall,
    leaveCall,
    toggleMic,
    toggleCam,
    setPeerVolume,
    startScreenShare,
    stopScreenShare
  };
}
