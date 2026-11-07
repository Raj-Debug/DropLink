import {
    createPeerConnection,
    createOffer,
    handleOffer,
    handleAnswer,
    handleIceCandidate
} from "./webrtc";

export function setupWebRTCListeners(socket) {

    // Laptop B receives an offer from Laptop A
    socket.on("webrtc:offer", async ({ offer, senderSocketId }) => {

        createPeerConnection(socket, senderSocketId, false);

        await handleOffer(offer, socket, senderSocketId);

    });

    // Laptop A receives an answer from Laptop B
    socket.on("webrtc:answer", async ({ answer }) => {

        await handleAnswer(answer);

    });

    // Both laptops receive ICE candidates
    socket.on("webrtc:ice-candidate", async ({ candidate }) => {

        await handleIceCandidate(candidate);

    });

}

export async function connectToDevice(socket, targetSocketId) {

    createPeerConnection(socket, targetSocketId, true);

    await createOffer(socket, targetSocketId);

}