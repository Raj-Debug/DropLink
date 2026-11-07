function signalingHandler(io, socket) {

    // RECEIVE AND FORWARD WEBRTC OFFER
    socket.on("webrtc:offer", ({ targetSocketId, offer }) => {
        try {
            io.to(targetSocketId).emit("webrtc:offer", {
                senderSocketId: socket.id,
                offer
            });
        } catch (err) {
            console.error("Offer forwarding error:", err);
        }
    });


    // RECEIVE AND FORWARD WEBRTC ANSWER
    socket.on("webrtc:answer", ({ targetSocketId, answer }) => {
        try {
            io.to(targetSocketId).emit("webrtc:answer", {
                senderSocketId: socket.id,
                answer
            });
        } catch (err) {
            console.error("Answer forwarding error:", err);
        }
    });


    // RECEIVE AND FORWARD ICE CANDIDATE
    socket.on("webrtc:ice-candidate", ({ targetSocketId, candidate }) => {
        try {
            io.to(targetSocketId).emit("webrtc:ice-candidate", {
                senderSocketId: socket.id,
                candidate
            });
        } catch (err) {
            console.error("ICE candidate forwarding error:", err);
        }
    });

}

module.exports = signalingHandler;