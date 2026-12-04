import { useEffect, useState } from 'react';
import { useCall } from '../context/CallContext';

function CallTimer() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return <span>{mm}:{ss}</span>;
}

const PhoneIcon = ({ className = '' }) => (
  <svg
    className={className}
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
  </svg>
);

function CallOverlay() {
  const {
    callState, remoteUser, isMuted, callNotice,
    acceptCall, rejectCall, endCall, toggleMute,
  } = useCall();

  const statusText = {
    incoming: 'Incoming audio call',
    calling: 'Calling...',
    connecting: 'Connecting...',
  }[callState];

  return (
    <>
      {callNotice && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] bg-[#111B21] text-white text-sm px-4 py-2 rounded-full shadow-lg">
          {callNotice}
        </div>
      )}

      {callState !== 'idle' && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-xs p-6 flex flex-col items-center">
            <div className="w-20 h-20 rounded-full bg-[#00A884] flex items-center justify-center text-white text-3xl font-medium mb-4">
              {remoteUser?.name?.[0]?.toUpperCase()}
            </div>
            <h2 className="text-lg font-medium text-[#111B21]">{remoteUser?.name}</h2>
            <p className="text-sm text-[#667781] mt-1 mb-6">
              {callState === 'connected' ? <CallTimer /> : statusText}
            </p>

            {callState === 'incoming' ? (
              <div className="flex gap-6">
                <button
                  onClick={rejectCall}
                  className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-colors"
                  title="Decline"
                >
                  <PhoneIcon className="rotate-[135deg]" />
                </button>
                <button
                  onClick={acceptCall}
                  className="w-14 h-14 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center transition-colors"
                  title="Accept"
                >
                  <PhoneIcon />
                </button>
              </div>
            ) : (
              <div className="flex gap-4 items-center">
                <button
                  onClick={toggleMute}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                    isMuted
                      ? 'bg-[#111B21] text-white'
                      : 'bg-[#F0F2F5] text-[#111B21] hover:bg-gray-200'
                  }`}
                >
                  {isMuted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  onClick={endCall}
                  className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-colors"
                  title="End call"
                >
                  <PhoneIcon className="rotate-[135deg]" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default CallOverlay;