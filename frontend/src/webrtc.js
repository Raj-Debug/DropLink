let onChannelOpen = () => {};
let onMessageReceived = () => {};



let fileMetadata = null;
let receivedChunks = [];
let receivedCount = 0;
export function setDataChannelCallbacks(callbacks) {
    onChannelOpen = callbacks.onOpen || (() => {});
    onMessageReceived = callbacks.onMessage || (() => {});
}

let peerConnection;
let dataChannel;

let pendingCandidates = [];

const configuration = {
    iceServers: [
        {
            urls: "stun:stun.l.google.com:19302"
        }
    ]
};

export function createPeerConnection(socket, targetSocketId, initiator) {

    peerConnection = new RTCPeerConnection(configuration);

    if (initiator) {
    dataChannel = peerConnection.createDataChannel("file");
    setupDataChannel(dataChannel);
}

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit("webrtc:ice-candidate", {
                targetSocketId,
                candidate: event.candidate
            });
        }
    };

   peerConnection.ondatachannel = (event) => {
    dataChannel = event.channel;
    setupDataChannel(dataChannel);
};
    return peerConnection;
}
export async function createOffer(socket, targetSocketId) {

    // Generate an offer
    const offer = await peerConnection.createOffer();

    // Save this offer as our local description
    await peerConnection.setLocalDescription(offer);

    // Send the offer to the other device through Socket.IO
    socket.emit("webrtc:offer", {
        targetSocketId,
        offer: peerConnection.localDescription
    });

}

export async function handleOffer(offer, socket, senderSocketId) {

    await peerConnection.setRemoteDescription(
        new RTCSessionDescription(offer)
    );

    await processPendingCandidates();

    const answer = await peerConnection.createAnswer();

    await peerConnection.setLocalDescription(answer);

    socket.emit("webrtc:answer", {
        targetSocketId: senderSocketId,
        answer: peerConnection.localDescription
    });
}

export async function handleAnswer(answer) {

    await peerConnection.setRemoteDescription(
        new RTCSessionDescription(answer)
    );

    await processPendingCandidates();
}

export async function handleIceCandidate(candidate) {
    if (!peerConnection.remoteDescription) {
        pendingCandidates.push(candidate);
        return;
    }

    await peerConnection.addIceCandidate(
        new RTCIceCandidate(candidate)
    );
}

async function processPendingCandidates() {
    for (const candidate of pendingCandidates) {
        await peerConnection.addIceCandidate(
            new RTCIceCandidate(candidate)
        );
    }

    pendingCandidates = [];
}


function setupDataChannel(channel) {
    channel.binaryType = "arraybuffer";

    channel.onopen = () => {
        console.log("DataChannel connected!");
        onChannelOpen();
    };

    channel.onclose = () => {
        console.log("DataChannel closed");
    };

    channel.onerror = (error) => {
        console.error("DataChannel error:", error);
    };

    channel.onmessage = (event) => {

        // Binary file chunk
        if (event.data instanceof ArrayBuffer) {
            if (!fileMetadata) {
                console.error("Received chunk without file metadata");
                return;
            }

            receivedChunks.push(event.data);
            receivedCount++;

            const progress = Math.round(
                (receivedCount / fileMetadata.totalChunks) * 100
            );

            console.log("Transfer progress:", progress + "%");
            return;
        }

        // String message: either control message or chat
        if (typeof event.data === "string") {
            let data;

            try {
                data = JSON.parse(event.data);
            } catch {
                onMessageReceived(event.data);
                return;
            }

            if (data.type === "file-start") {
                fileMetadata = data;
                receivedChunks = [];
                receivedCount = 0;

                console.log("Receiving:", fileMetadata.name);
            }

            else if (data.type === "file-end") {
                if (!fileMetadata ||
                    receivedCount !== fileMetadata.totalChunks) {
                    console.error("File transfer incomplete");
                    return;
                }

                const blob = new Blob(receivedChunks, {
                    type: fileMetadata.mimeType
                });

                const url = URL.createObjectURL(blob);

                const a = document.createElement("a");
                a.href = url;
                a.download = fileMetadata.name;
                a.click();

                setTimeout(() => URL.revokeObjectURL(url), 1000);

                console.log("File received successfully!");

                fileMetadata = null;
                receivedChunks = [];
                receivedCount = 0;
            }
        }
    };
}


export async function sendFile(file) {
    if (!dataChannel || dataChannel.readyState !== "open") {
        console.log("DataChannel is not ready");
        return;
    }

    const CHUNK_SIZE = 16 * 1024;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    // 1. Send file metadata
    dataChannel.send(JSON.stringify({
        type: "file-start",
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        totalChunks
    }));

    // 2. Send file in chunks
    for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = start + CHUNK_SIZE;

        const chunk = file.slice(start, end);
        const buffer = await chunk.arrayBuffer();

        dataChannel.send(buffer);
    }

    // 3. Tell receiver that transfer is complete
    dataChannel.send(JSON.stringify({
        type: "file-end"
    }));

    console.log("File sent successfully!");
}

export function sendMessage(message) {
    if (!dataChannel || dataChannel.readyState !== "open") {
        console.log("DataChannel is not ready");
        return;
    }

    dataChannel.send(message);
}