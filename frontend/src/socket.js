import { io } from "socket.io-client";
import { setupWebRTCListeners } from "./webrtcListeners";

const BACKEND_URL =
    import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

let socket;

export function connectSocket(deviceName) {
    socket = io(BACKEND_URL, {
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
