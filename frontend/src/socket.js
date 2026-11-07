import { io } from "socket.io-client";
import { setupWebRTCListeners } from "./webrtcListeners";

let socket;

export function connectSocket(deviceName) {
    socket = io("http://localhost:5000", {
        auth: {
            deviceName: deviceName
        }
    });

    setupWebRTCListeners(socket);

    return socket;
}

export function getSocket() {
    return socket;
}

export function disconnectSocket() {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}