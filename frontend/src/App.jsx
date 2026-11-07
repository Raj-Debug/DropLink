
import { useEffect, useRef, useState } from "react";
import "./App.css";

import { connectSocket } from "./socket";
import { connectToDevice } from "./webrtcListeners";
import { sendFile, setDataChannelCallbacks } from "./webrtc";

function Icon({ name, size = 19 }) {
    const paths = {
        zap: <path d="m13 2-3 9h7l-6 11 3-9H7l6-11Z" />,
        laptop: <>
            <rect x="4" y="4" width="16" height="12" rx="2" />
            <path d="M2 20h20l-2-4H4l-2 4Z" />
        </>,
        arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
        copy: <>
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
        </>,
        shield: <>
            <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
            <path d="m9 12 2 2 4-4" />
        </>,
        upload: <>
            <path d="M12 16V4m-5 5 5-5 5 5" />
            <path d="M4 16v4h16v-4" />
        </>,
        file: <>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
            <path d="M14 2v6h6M8 13h8M8 17h8" />
        </>,
        wifi: <>
            <path d="M5 12.5a11 11 0 0 1 14 0" />
            <path d="M8.5 16a5.5 5.5 0 0 1 7 0" />
            <path d="M12 20h.01" />
        </>,
        check: <path d="m5 12 4 4L19 6" />,
        smartphone: <>
            <rect x="6" y="2" width="12" height="20" rx="2" />
            <path d="M11 18h2" />
        </>
    };

    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {paths[name] || paths.zap}
        </svg>
    );
}

function formatBytes(bytes) {
    if (!bytes) return "0 Bytes";

    const units = ["Bytes", "KB", "MB", "GB"];
    const index = Math.min(
        Math.floor(Math.log(bytes) / Math.log(1024)),
        units.length - 1
    );

    return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
}

function App() {
    const [deviceName, setDeviceName] = useState("");
    const [socket, setSocket] = useState(null);

    const [isSocketConnected, setIsSocketConnected] = useState(false);
    const [isSocketConnecting, setIsSocketConnecting] = useState(false);
    const [isPeerConnected, setIsPeerConnected] = useState(false);

    const [status, setStatus] = useState("Waiting for your device");
    const [peerName, setPeerName] = useState("");

    const [pairingCode, setPairingCode] = useState("");
    const [enteredCode, setEnteredCode] = useState("");
    const [codeExpiresAt, setCodeExpiresAt] = useState(null);
    const [codeSecondsLeft, setCodeSecondsLeft] = useState(0);
    const [isPairing, setIsPairing] = useState(false);

    const [selectedFile, setSelectedFile] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isSendingFile, setIsSendingFile] = useState(false);

    const socketRef = useRef(null);
    const fileInputRef = useRef(null);
    const peerNameRef = useRef("Other device");

    // Pairing code countdown
    useEffect(() => {
        if (!codeExpiresAt) {
            setCodeSecondsLeft(0);
            return;
        }

        function updateCountdown() {
            const remaining = Math.max(
                0,
                Math.ceil((codeExpiresAt - Date.now()) / 1000)
            );

            setCodeSecondsLeft(remaining);

            if (remaining === 0) {
                setPairingCode("");
                setCodeExpiresAt(null);
                setStatus("Code expired. Generate a new one.");
            }
        }

        updateCountdown();
        const timer = setInterval(updateCountdown, 1000);

        return () => clearInterval(timer);
    }, [codeExpiresAt]);

    // Socket cleanup
    useEffect(() => {
        return () => {
            if (socketRef.current) {
                socketRef.current.removeAllListeners();
                socketRef.current.disconnect();
                socketRef.current = null;
            }
        };
    }, []);

    // Connect device to backend
    function handleConnect() {
        if (!deviceName.trim()) {
            setStatus("Enter a device name first.");
            return;
        }

        if (socketRef.current?.connected) return;

        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
        }

        setIsSocketConnecting(true);
        setStatus("Connecting to DropLink...");

        setDataChannelCallbacks({
            onOpen: () => {
                setIsPeerConnected(true);
                setIsPairing(false);
                setStatus("Direct connection established.");
            }
        });

        try {
            const newSocket = connectSocket(deviceName.trim());

            socketRef.current = newSocket;
            setSocket(newSocket);

            newSocket.on("connect", () => {
                setIsSocketConnected(true);
                setIsSocketConnecting(false);
                setStatus("Online. Ready to share.");
            });

            newSocket.on("connect_error", (err) => {
                console.error("Socket error:", err);
                setIsSocketConnected(false);
                setIsSocketConnecting(false);
                setStatus(`Connection failed: ${err.message}`);
            });

            newSocket.on("disconnect", () => {
                setIsSocketConnected(false);
                setIsSocketConnecting(false);
                setIsPeerConnected(false);
                setStatus("Server connection interrupted.");
            });

            // Receive generated pairing code
            newSocket.on("pairing:code", ({ code, expiresIn }) => {
                setPairingCode(code);
                setCodeExpiresAt(Date.now() + expiresIn * 1000);
                setStatus("Your pairing code is ready.");
            });

            // Device B has found Device A
            newSocket.on(
                "pairing:matched",
                async ({ targetSocketId, targetDeviceName }) => {
                    peerNameRef.current = targetDeviceName || "Other device";
                    setPeerName(peerNameRef.current);
                    setIsPairing(false);
                    setStatus(`Connecting to ${peerNameRef.current}...`);

                    try {
                        await connectToDevice(newSocket, targetSocketId);
                    } catch (err) {
                        console.error("WebRTC error:", err);
                        setStatus("Could not establish WebRTC connection.");
                    }
                }
            );

            // Device A receives notification
            newSocket.on(
                "pairing:peer-found",
                ({ requesterDeviceName }) => {
                    peerNameRef.current = requesterDeviceName || "Other device";
                    setPeerName(peerNameRef.current);
                    setStatus(`${peerNameRef.current} is connecting...`);
                }
            );

            newSocket.on("pairing:error", ({ message }) => {
                setIsPairing(false);
                setStatus(message || "Pairing failed.");
            });

        } catch (err) {
            console.error(err);
            setIsSocketConnecting(false);
            setStatus("Could not start connection.");
        }
    }

    // Generate pairing code
    function handleGenerateCode() {
        if (!isSocketConnected || !socket) {
            setStatus("Connect your device first.");
            return;
        }

        setPairingCode("");
        setCodeExpiresAt(null);
        setStatus("Generating code...");

        socket.emit("pairing:create");
    }

    // Join another device
    function handleJoin() {
        if (!isSocketConnected || !socket) {
            setStatus("Connect your device first.");
            return;
        }

        if (!/^\d{6}$/.test(enteredCode)) {
            setStatus("Enter a valid six-digit code.");
            return;
        }

        setIsPairing(true);
        setStatus("Finding device...");

        socket.emit("pairing:request", {
            code: enteredCode
        });
    }

    // Copy pairing code
    async function handleCopyCode() {
        if (!pairingCode) return;

        try {
            await navigator.clipboard.writeText(pairingCode);
            setStatus("Pairing code copied.");
        } catch (err) {
            console.error(err);
            setStatus("Copy unavailable. Select the code manually.");
        }
    }

    // Select a file
    function handleFileSelection(file) {
        if (!file) return;

        setSelectedFile(file);
        setStatus("File ready to send.");
    }

    // Drag and drop
    function handleDrop(event) {
        event.preventDefault();
        setIsDragging(false);

        const file = event.dataTransfer.files?.[0];

        if (file) handleFileSelection(file);
    }

    // Send file over WebRTC
    async function handleSendFile() {
        if (!selectedFile || !isPeerConnected || isSendingFile) return;

        try {
            setIsSendingFile(true);
            setStatus(`Sending ${selectedFile.name}...`);

            await sendFile(selectedFile);

            setStatus("File sent successfully.");
        } catch (err) {
            console.error("File transfer error:", err);
            setStatus("File transfer failed.");
        } finally {
            setIsSendingFile(false);
        }
    }

    const connectionLabel = isPeerConnected
        ? "DIRECT LINK ACTIVE"
        : isSocketConnected
            ? "READY TO PAIR"
            : isSocketConnecting
                ? "CONNECTING"
                : "OFFLINE";

    const minutes = String(
        Math.floor(codeSecondsLeft / 60)
    ).padStart(2, "0");

    const seconds = String(
        codeSecondsLeft % 60
    ).padStart(2, "0");

    const codeProgress = codeSecondsLeft
        ? (codeSecondsLeft / 120) * 100
        : 0;

    return (
        <main className="drop-page">
            <div className="ambient ambient-one" />
            <div className="ambient ambient-two" />
            <div className="ambient ambient-three" />
            <div className="background-grid" />

            <div className="app-container">

                {/* NAVIGATION */}
                <header className="topbar">
                    <div className="brand">
                        <div className="brand-mark">
                            <Icon name="zap" size={19} />
                        </div>

                        <span className="brand-name">
                            drop<span>link</span>
                        </span>
                    </div>

                    <div className="topbar-right">
                        <span className="topbar-caption">
                            DIRECT TRANSFER PROTOCOL
                        </span>

                        <div className={`connection-pill ${isSocketConnected ? "online" : ""}`}>
                            <span className="connection-dot" />
                            {connectionLabel}
                        </div>
                    </div>
                </header>

                {/* HERO */}
                <section className="hero">
                    <div className="hero-content">
                        <div className="eyebrow">
                            <span className="eyebrow-line" />
                            PEER-TO-PEER FILE SHARING
                        </div>

                        <h1>
                            Your files.
                            <br />
                            <span>Your connection.</span>
                        </h1>

                        <p className="hero-description">
                            Move anything, directly between your devices.
                            No cloud uploads. No accounts. Just a connection.
                        </p>

                        <div className="hero-details">
                            <span>
                                <Icon name="shield" size={15} />
                                Private by design
                            </span>

                            <span>
                                <Icon name="wifi" size={15} />
                                Direct device transfer
                            </span>
                        </div>
                    </div>

                    {/* CONNECTION VISUAL */}
                    <div className="hero-art">
                        <div className="orbit orbit-one" />
                        <div className="orbit orbit-two" />
                        <div className="orbit orbit-three" />

                        <div className="art-center">
                            <div className="art-device art-device-left">
                                <Icon name="laptop" size={31} />
                                <span>DEVICE A</span>
                            </div>

                            <div className="art-connection">
                                <span className="art-packet packet-one" />
                                <span className="art-packet packet-two" />
                                <span className="art-packet packet-three" />
                            </div>

                            <div className="art-device art-device-right">
                                <Icon name="smartphone" size={29} />
                                <span>DEVICE B</span>
                            </div>
                        </div>

                        <div className="art-label">
                            <span className="art-label-dot" />
                            NO CLOUD IN BETWEEN
                        </div>

                        <div className="art-coordinate">P2P / 001</div>
                    </div>
                </section>

                {/* PAIRING PANELS */}
                <section className="connection-grid">

                    {/* YOUR DEVICE */}
                    <article className="panel device-panel">
                        <div className="panel-top">
                            <div className="panel-kicker">
                                <span className="panel-number">01</span>
                                YOUR DEVICE
                            </div>

                            <span className="panel-icon dark-icon">
                                <Icon name="laptop" size={19} />
                            </span>
                        </div>

                        <div className="panel-heading">
                            <h2>
                                Make yourself
                                <br />
                                <span>discoverable.</span>
                            </h2>

                            <p>
                                Name your device and get ready to share
                                something.
                            </p>
                        </div>

                        <div className="device-form">
                            <label htmlFor="device-name">DEVICE NAME</label>

                            <div className="device-input">
                                <Icon name="laptop" size={18} />

                                <input
                                    id="device-name"
                                    type="text"
                                    placeholder="e.g. My Laptop"
                                    value={deviceName}
                                    maxLength={30}
                                    onChange={(e) => setDeviceName(e.target.value)}
                                    disabled={isSocketConnected || isSocketConnecting}
                                />

                                <span className={`input-state ${isSocketConnected ? "active" : ""}`} />
                            </div>

                            <button
                                className="button button-blue"
                                onClick={handleConnect}
                                disabled={isSocketConnected || isSocketConnecting}
                            >
                                {isSocketConnected
                                    ? "Device is online"
                                    : isSocketConnecting
                                        ? "Connecting..."
                                        : "Connect this device"}

                                <Icon name="arrow" size={17} />
                            </button>
                        </div>

                        <div className="code-card">
                            <div className="code-card-top">
                                <span>YOUR PAIRING CODE</span>

                                <span className="code-expiry">
                                    {pairingCode
                                        ? `${minutes}:${seconds} LEFT`
                                        : "VALID FOR 2 MIN"}
                                </span>
                            </div>

                            <div className={`code-display ${pairingCode ? "has-code" : ""}`}>
                                {pairingCode ? (
                                    <>
                                        <span className="code-value">
                                            {pairingCode.slice(0, 3)} {pairingCode.slice(3)}
                                        </span>

                                        <button
                                            className="copy-button"
                                            onClick={handleCopyCode}
                                            aria-label="Copy pairing code"
                                        >
                                            <Icon name="copy" size={17} />
                                        </button>
                                    </>
                                ) : (
                                    <span className="code-placeholder">
                                        <span>•••</span> <span>•••</span>
                                    </span>
                                )}
                            </div>

                            <div className="code-progress">
                                <div
                                    className="code-progress-fill"
                                    style={{ width: `${codeProgress}%` }}
                                />
                            </div>

                            <div className="code-card-bottom">
                                <span>
                                    {pairingCode
                                        ? "Share this code with the other device."
                                        : "A fresh code for a new connection."}
                                </span>

                                <Icon name="shield" size={15} />
                            </div>
                        </div>

                        <button
                            className="button button-outline-light"
                            onClick={handleGenerateCode}
                            disabled={!isSocketConnected}
                        >
                            <Icon name="zap" size={17} />
                            Generate pairing code
                        </button>
                    </article>

                    {/* JOIN DEVICE */}
                    <article className="panel join-panel">
                        <div className="panel-top">
                            <div className="panel-kicker">
                                <span className="panel-number">02</span>
                                JOIN A DEVICE
                            </div>

                            <span className="panel-icon light-icon">
                                <Icon name="wifi" size={19} />
                            </span>
                        </div>

                        <div className="panel-heading">
                            <h2>
                                Have a code?
                                <br />
                                <span>Let's make a link.</span>
                            </h2>

                            <p>
                                Enter the six-digit code displayed on
                                the device you want to connect to.
                            </p>
                        </div>

                        <div className="join-form">
                            <label htmlFor="pairing-code">
                                SIX-DIGIT PAIRING CODE
                            </label>

                            <div className="pairing-input-wrap">
                                <input
                                    id="pairing-code"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    placeholder="000000"
                                    value={enteredCode}
                                    onChange={(e) => {
                                        setEnteredCode(
                                            e.target.value.replace(/\D/g, "").slice(0, 6)
                                        );
                                    }}
                                    disabled={
                                        !isSocketConnected ||
                                        isPairing ||
                                        isPeerConnected
                                    }
                                />

                                <span className="code-character-count">
                                    {enteredCode.length}/6
                                </span>
                            </div>

                            <button
                                className="button button-dark"
                                onClick={handleJoin}
                                disabled={
                                    !isSocketConnected ||
                                    enteredCode.length !== 6 ||
                                    isPairing ||
                                    isPeerConnected
                                }
                            >
                                {isPairing ? "Finding device..." : "Connect to device"}
                                <Icon name="arrow" size={18} />
                            </button>
                        </div>

                        <div className={`status-card ${isPeerConnected ? "status-connected" : ""}`}>
                            <div className="status-card-icon">
                                <Icon
                                    name={isPeerConnected ? "check" : "wifi"}
                                    size={19}
                                />
                            </div>

                            <div className="status-card-content">
                                <span>
                                    {isPeerConnected
                                        ? "DIRECT CONNECTION"
                                        : "CONNECTION STATUS"}
                                </span>

                                <strong>
                                    {isPeerConnected
                                        ? `Connected to ${peerName}`
                                        : status}
                                </strong>
                            </div>

                            <span className="status-live-dot" />
                        </div>

                        <div className="connection-note">
                            <div className="note-icon">
                                <Icon name="shield" size={17} />
                            </div>

                            <p>
                                Your devices negotiate a direct WebRTC
                                connection. The file itself does not
                                pass through your application server.
                            </p>
                        </div>

                        <div className="join-decoration">
                            <span>NO ACCOUNT</span>
                            <span className="decoration-dot" />
                            <span>NO CLOUD STORAGE</span>
                            <span className="decoration-dot" />
                            <span>DIRECT P2P</span>
                        </div>
                    </article>
                </section>

                {/* FILE TRANSFER */}
                <section className="transfer-layout">

                    <article className="panel transfer-panel">
                        <div className="section-heading">
                            <div>
                                <div className="panel-kicker">
                                    <span className="panel-number">03</span>
                                    TRANSFER CONSOLE
                                </div>

                                <h2>Send something.</h2>

                                <p>
                                    Drop a file into the transfer zone.
                                    It goes directly to the other device.
                                </p>
                            </div>

                            <span className="panel-icon tool-icon">
                                <Icon name="upload" size={20} />
                            </span>
                        </div>

                        <label
                            className={`drop-zone ${isDragging ? "dragging" : ""} ${selectedFile ? "file-selected" : ""}`}
                            htmlFor="file-picker"
                            onDragOver={(e) => {
                                e.preventDefault();
                                setIsDragging(true);
                            }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={handleDrop}
                        >
                            <input
                                ref={fileInputRef}
                                id="file-picker"
                                type="file"
                                onChange={(e) => {
                                    handleFileSelection(e.target.files?.[0]);
                                    e.target.value = "";
                                }}
                            />

                            <div className="drop-icon">
                                <Icon
                                    name={selectedFile ? "file" : "upload"}
                                    size={26}
                                />
                            </div>

                            {selectedFile ? (
                                <div className="selected-file-info">
                                    <strong>{selectedFile.name}</strong>
                                    <span>{formatBytes(selectedFile.size)}</span>
                                    <span className="change-file">
                                        Click to choose another file
                                    </span>
                                </div>
                            ) : (
                                <div className="drop-copy">
                                    <strong>Drop it here.</strong>
                                    <span>
                                        Drag a file or <b>browse your device</b>
                                    </span>
                                    <small>Any file type · Direct transfer</small>
                                </div>
                            )}

                            <div className="drop-zone-corner">
                                <Icon name="arrow" size={19} />
                            </div>
                        </label>

                        <div className="transfer-bottom">
                            <div className="transfer-info">
                                <span className={`transfer-indicator ${isPeerConnected ? "active" : ""}`} />
                                {isPeerConnected
                                    ? `LINK ACTIVE · ${peerName}`
                                    : "WAITING FOR CONNECTION"}
                            </div>

                            <button
                                className="button button-blue send-file-button"
                                onClick={handleSendFile}
                                disabled={
                                    !selectedFile ||
                                    !isPeerConnected ||
                                    isSendingFile
                                }
                            >
                                {isSendingFile ? "Sending..." : "Send file"}
                                <Icon name="arrow" size={17} />
                            </button>
                        </div>
                    </article>

                    {/* CONNECTION INFO */}
                    <aside className="panel connection-panel">
                        <div className="panel-kicker">
                            <span className="panel-number">04</span>
                            UNDER THE HOOD
                        </div>

                        <h2>
                            Nothing in
                            <br />
                            the middle.
                        </h2>

                        <div className="network-visual">
                            <div className="network-node">
                                <Icon name="laptop" size={21} />
                                <span>YOU</span>
                            </div>

                            <div className="network-line">
                                <span className="network-pulse" />
                                <span className="network-line-label">WEBRTC</span>
                            </div>

                            <div className="network-node">
                                <Icon name="smartphone" size={21} />
                                <span>PEER</span>
                            </div>
                        </div>

                        <div className="architecture-list">
                            <div className="architecture-item">
                                <span className="architecture-symbol">01</span>
                                <div>
                                    <strong>Socket.IO</strong>
                                    <span>Finds and connects devices</span>
                                </div>
                                <span className="architecture-state">
                                    {isSocketConnected ? "ONLINE" : "IDLE"}
                                </span>
                            </div>

                            <div className="architecture-item">
                                <span className="architecture-symbol">02</span>
                                <div>
                                    <strong>WebRTC</strong>
                                    <span>Creates a direct data channel</span>
                                </div>
                                <span className="architecture-state">
                                    {isPeerConnected ? "ACTIVE" : "IDLE"}
                                </span>
                            </div>

                            <div className="architecture-item">
                                <span className="architecture-symbol">03</span>
                                <div>
                                    <strong>DataChannel</strong>
                                    <span>Moves the file between devices</span>
                                </div>
                                <span className="architecture-state">
                                    {isPeerConnected ? "READY" : "WAIT"}
                                </span>
                            </div>
                        </div>

                        <div className="connection-panel-foot">
                            <Icon name="shield" size={16} />
                            <span>
                                Your backend coordinates the connection.
                                Your file travels peer-to-peer.
                            </span>
                        </div>
                    </aside>
                </section>

                {/* FOOTER */}
                <footer className="footer">
                    <div className="footer-brand">
                        <span className="footer-mark">d.</span>
                        <span>Made for moving things.</span>
                    </div>

                    <div className="footer-right">
                        <span>PEER-TO-PEER, ALWAYS</span>
                        <span className="footer-dot" />
                        <span>DROPLINK © 2026</span>
                    </div>
                </footer>

            </div>
        </main>
    );
}

export default App;
