const { Server } = require('socket.io');

let io;
const userSocketMap = {}; // { userId: socketId }

const initSocket = (server) => {
  io = new Server(server, {
    cors: {
    origin: ['http://localhost:5173', 'https://whatsapp-clone-jade-alpha.vercel.app'],
    credentials: true,
  },
  });

  io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    const userId = socket.handshake.query.userId;
    if (userId) {
      userSocketMap[userId] = socket.id;
    }

    // Let everyone know who's currently online
    io.emit('getOnlineUsers', Object.keys(userSocketMap));

    //Typing indicator
    socket.on('typing',({receiverId,conversationId})=>{
      const receiverSocketId = userSocketMap[receiverId];
      if(receiverSocketId){
        io.to(receiverSocketId).emit('userTyping',{conversationId,senderId:userId});
      }
    });

    socket.on('stopTyping', ({ receiverId, conversationId }) => {
      const receiverSocketId = userSocketMap[receiverId];
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('userStoppedTyping', { conversationId, senderId: userId });
      }
    });


    socket.on('disconnect', () => {
      console.log('A user disconnected:', socket.id);
      delete userSocketMap[userId];
      io.emit('getOnlineUsers', Object.keys(userSocketMap));
    });

    // --- Audio call signaling ---
    // The server never touches audio. It only relays setup messages between the two users.

    socket.on('callUser', ({ to, offer, callerName }) => {
  const receiverSocketId = userSocketMap[to];
  if (!receiverSocketId) {
    // Callee is offline
    socket.emit('callUnavailable');
    return;
  }
  io.to(receiverSocketId).emit('incomingCall', {
    from: userId,
    callerName,
    offer,
  });
});

socket.on('answerCall', ({ to, answer }) => {
  const callerSocketId = userSocketMap[to];
  if (callerSocketId) {
    io.to(callerSocketId).emit('callAccepted', { answer });
  }
});

socket.on('iceCandidate', ({ to, candidate }) => {
  const targetSocketId = userSocketMap[to];
  if (targetSocketId) {
    io.to(targetSocketId).emit('iceCandidate', { from: userId, candidate });
  }
});

socket.on('rejectCall', ({ to }) => {
  const callerSocketId = userSocketMap[to];
  if (callerSocketId) {
    io.to(callerSocketId).emit('callRejected', { from: userId });
  }
});

socket.on('endCall', ({ to }) => {
  const targetSocketId = userSocketMap[to];
  if (targetSocketId) {
    io.to(targetSocketId).emit('callEnded', { from: userId });
  }
});

    
  });
};

const getReceiverSocketId = (receiverId) => {
  return userSocketMap[receiverId];
};

module.exports = { initSocket, getReceiverSocketId, getIO: () => io };