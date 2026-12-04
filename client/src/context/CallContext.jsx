import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useSocket } from './SocketContext';
import { useAuth } from './AuthContext';

const CallContext = createContext();
export const useCall = () => useContext(CallContext);

const ICE_CONFIG = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export const CallProvider = ({ children }) => {
  const { socket } = useSocket();
  const { user } = useAuth();

  // idle | calling | incoming | connecting | connected
  const [callState, setCallState] = useState('idle');
  const [remoteUser, setRemoteUser] = useState(null); // { id, name }
  const [isMuted, setIsMuted] = useState(false);
  const [callNotice, setCallNotice] = useState('');

  const pcRef = useRef(null);                 // the RTCPeerConnection
  const localStreamRef = useRef(null);        // our microphone stream
  const remoteAudioRef = useRef(null);        // <audio> element that plays the other person
  const pendingCandidatesRef = useRef([]);    // ICE candidates that arrived too early
  const incomingOfferRef = useRef(null);      // the offer, held until we accept
  const callStateRef = useRef('idle');        // live copy of callState for event handlers
  const remoteUserRef = useRef(null);         // live copy of remoteUser for event handlers

  const changeCallState = useCallback((state) => {
    callStateRef.current = state;
    setCallState(state);
  }, []);

  const setRemote = useCallback((remote) => {
    remoteUserRef.current = remote;
    setRemoteUser(remote);
  }, []);

  const showNotice = useCallback((message) => {
    setCallNotice(message);
    setTimeout(() => setCallNotice(''), 3000);
  }, []);

  // Tear everything down and return to idle
  const cleanup = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((track) => track.stop()); // releases the mic
    localStreamRef.current = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    pendingCandidatesRef.current = [];
    incomingOfferRef.current = null;
    setRemote(null);
    setIsMuted(false);
    changeCallState('idle');
  }, [changeCallState, setRemote]);

  const flushPendingCandidates = useCallback(async (pc) => {
    for (const candidate of pendingCandidatesRef.current) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        console.warn('Failed to add queued ICE candidate', err);
      }
    }
    pendingCandidatesRef.current = [];
  }, []);

  const getMicrophone = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    localStreamRef.current = stream;
    return stream;
  };

  const createPeerConnection = (targetId) => {
    const pc = new RTCPeerConnection(ICE_CONFIG);

    // Every route the browser discovers gets relayed to the other user via the server
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('iceCandidate', { to: targetId, candidate: event.candidate });
      }
    };

    // The other person's audio arrives here
    pc.ontrack = (event) => {
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') changeCallState('connected');
      if (pc.connectionState === 'failed') {
        showNotice('Call failed: could not establish a connection');
        cleanup();
      }
    };

    pcRef.current = pc;
    return pc;
  };

  // --- Actions the UI will call ---

  const startCall = async (targetId, targetName) => {
    if (callStateRef.current !== 'idle') return;
    try {
      setRemote({ id: targetId, name: targetName });
      changeCallState('calling');

      const stream = await getMicrophone();
      const pc = createPeerConnection(targetId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socket.emit('callUser', { to: targetId, offer, callerName: user.username });
    } catch (err) {
      console.error(err);
      showNotice('Could not access microphone');
      cleanup();
    }
  };

  const acceptCall = async () => {
    const target = remoteUserRef.current;
    if (!target || !incomingOfferRef.current) return;
    try {
      changeCallState('connecting');

      const stream = await getMicrophone();
      const pc = createPeerConnection(target.id);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(incomingOfferRef.current));
      await flushPendingCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socket.emit('answerCall', { to: target.id, answer });
    } catch (err) {
      console.error(err);
      socket.emit('rejectCall', { to: target.id }); // don't leave the caller hanging
      showNotice('Could not access microphone');
      cleanup();
    }
  };

  const rejectCall = () => {
    if (remoteUserRef.current) {
      socket.emit('rejectCall', { to: remoteUserRef.current.id });
    }
    cleanup();
  };

  const endCall = () => {
    if (remoteUserRef.current) {
      socket.emit('endCall', { to: remoteUserRef.current.id });
    }
    cleanup();
  };

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setIsMuted(!track.enabled);
  };

  // --- Listening for the other side's signaling events ---

  useEffect(() => {
    if (!socket) return;

    const handleIncomingCall = ({ from, callerName, offer }) => {
      if (callStateRef.current !== 'idle') {
        socket.emit('rejectCall', { to: from }); // already busy
        return;
      }
      incomingOfferRef.current = offer;
      setRemote({ id: from, name: callerName });
      changeCallState('incoming');
    };

    const handleCallAccepted = async ({ answer }) => {
      const pc = pcRef.current;
      if (!pc) return;
      changeCallState('connecting');
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      await flushPendingCandidates(pc);
    };

    const handleIceCandidate = async ({ from, candidate }) => {
      if (from !== remoteUserRef.current?.id) return;
      const pc = pcRef.current;
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(candidate);
        } catch (err) {
          console.warn('Failed to add ICE candidate', err);
        }
      } else {
        pendingCandidatesRef.current.push(candidate); // too early, hold it
      }
    };

    const handleCallRejected = ({ from }) => {
      if (from !== remoteUserRef.current?.id) return;
      showNotice('Call declined');
      cleanup();
    };

    const handleCallEnded = ({ from }) => {
      if (from !== remoteUserRef.current?.id) return;
      showNotice('Call ended');
      cleanup();
    };

    const handleCallUnavailable = () => {
      showNotice('User is offline');
      cleanup();
    };

    socket.on('incomingCall', handleIncomingCall);
    socket.on('callAccepted', handleCallAccepted);
    socket.on('iceCandidate', handleIceCandidate);
    socket.on('callRejected', handleCallRejected);
    socket.on('callEnded', handleCallEnded);
    socket.on('callUnavailable', handleCallUnavailable);

    return () => {
      socket.off('incomingCall', handleIncomingCall);
      socket.off('callAccepted', handleCallAccepted);
      socket.off('iceCandidate', handleIceCandidate);
      socket.off('callRejected', handleCallRejected);
      socket.off('callEnded', handleCallEnded);
      socket.off('callUnavailable', handleCallUnavailable);
    };
  }, [socket, changeCallState, setRemote, showNotice, cleanup, flushPendingCandidates]);

  // Make sure the mic is released if the app unmounts mid-call
  useEffect(() => () => cleanup(), [cleanup]);

  return (
    <CallContext.Provider
      value={{
        callState, remoteUser, isMuted, callNotice,
        startCall, acceptCall, rejectCall, endCall, toggleMute,
      }}
    >
      {children}
      <audio ref={remoteAudioRef} autoPlay />
    </CallContext.Provider>
  );
};