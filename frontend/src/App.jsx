
import { useEffect, useRef, useState } from "react";
import "./App.css";

import { connectSocket } from "./socket";
import { connectToDevice } from "./webrtcListeners";
import { sendFile, setDataChannelCallbacks } from "./webrtc";

function Icon({ name, size = 19 }) {
    const icons = {
        bolt: <path d="m13 2-3 9h7l-6 11 3-9H7l6-11Z" />,
        laptop: <>
            <rect x="4" y="4" width="16" height="12" rx="2" />
            <path d="M2 20h20l-2-4H4l-2 4Z" />
        </>,
        phone: <>
            <rect x="6" y="2" width="12" height="20" rx="2" />
            <path d="M11 18h2" />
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
        sparkle: <>
            <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" />
            <path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z" />
        </>,
        link: <>
            <path d="M10 13a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 3l-1.7 1.7" />
            <path d="M14 11a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 21l1.7-1.7" />
        </>,
        close: <path d="m18 6-12 12M6 6l12 12" />,
        folder: <>
            <path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
            <path d="M3 9h18" />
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
            {icons[name] || icons.sparkle}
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
    const peerNameRef = useRef("Other device");

    // Pairing-code countdown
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
                setStatus("That code expired. Make a fresh one!");
            }
        }

        updateCountdown();

        const timer = setInterval(updateCountdown, 1000);
        return () => clearInterval(timer);
    }, [codeExpiresAt]);

    // Clean up when the app unmounts
    useEffect(() => {
        return () => {
            if (socketRef.current) {
                socketRef.current.removeAllListeners();
                socketRef.current.disconnect();
                socketRef.current = null;
            }
        };
    }, []);

    // CONNECT DEVICE
    function handleConnect() {
        if (!deviceName.trim()) {
            setStatus("Give your device a name first.");
            return;
        }

        if (socketRef.current?.connected) return;

        if (socketRef.current) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
        }

        setIsSocketConnecting(true);
        setStatus("Getting things ready...");

        setDataChannelCallbacks({
            onOpen: () => {
                setIsPeerConnected(true);
                setIsPairing(false);
                setStatus("You're connected. Let the sharing begin!");
            }
        });

        try {
            const newSocket = connectSocket(deviceName.trim());

            socketRef.current = newSocket;
            setSocket(newSocket);

            newSocket.on("connect", () => {
                setIsSocketConnected(true);
                setIsSocketConnecting(false);
                setStatus("You're online. Ready when you are.");
            });

            newSocket.on("connect_error", (err) => {
                console.error("Socket error:", err);

                setIsSocketConnected(false);
                setIsSocketConnecting(false);
                setStatus(`Couldn't connect: ${err.message}`);
            });

            newSocket.on("disconnect", (reason) => {
                setIsSocketConnected(false);
                setIsSocketConnecting(false);
                setIsPeerConnected(false);

                if (reason === "io client disconnect") {
                    setStatus("You've disconnected.");
                } else {
                    setStatus("Connection interrupted. Try again.");
                }
            });

            // Generated code
            newSocket.on("pairing:code", ({ code, expiresIn }) => {
                setPairingCode(code);
                setCodeExpiresAt(Date.now() + expiresIn * 1000);
                setStatus("Your code is ready. Go share it!");
            });

            // Device found
            newSocket.on(
                "pairing:matched",
                async ({ targetSocketId, targetDeviceName }) => {
                    peerNameRef.current = targetDeviceName || "Your other device";
                    setPeerName(peerNameRef.current);
                    setIsPairing(false);
                    setStatus(`Making a connection to ${peerNameRef.current}...`);

                    try {
                        await connectToDevice(newSocket, targetSocketId);
                    } catch (err) {
                        console.error("WebRTC error:", err);
                        setStatus("Couldn't connect to the other device.");
                    }
                }
            );

            // Other device found us
            newSocket.on(
                "pairing:peer-found",
                ({ requesterDeviceName }) => {
                    peerNameRef.current = requesterDeviceName || "Your other device";
                    setPeerName(peerNameRef.current);
                    setStatus(`${peerNameRef.current} found you! Connecting...`);
                }
            );

            // Pairing error
            newSocket.on("pairing:error", ({ message }) => {
                setIsPairing(false);
                setStatus(message || "Something went wrong. Try again.");
            });

        } catch (err) {
            console.error(err);
            setIsSocketConnecting(false);
            setStatus("Couldn't start the connection.");
        }
    }

    // GENERATE CODE
    function handleGenerateCode() {
        if (!isSocketConnected || !socket) {
            setStatus("Connect your device first.");
            return;
        }

        setPairingCode("");
        setCodeExpiresAt(null);
        setStatus("Making your code...");

        socket.emit("pairing:create");
    }

    // JOIN WITH CODE
    function handleJoin() {
        if (!isSocketConnected || !socket) {
            setStatus("Connect your device first.");
            return;
        }

        if (!/^\d{6}$/.test(enteredCode)) {
            setStatus("That code needs six digits.");
            return;
        }

        setIsPairing(true);
        setStatus("Looking for your other device...");

        socket.emit("pairing:request", {
            code: enteredCode
        });
    }

    // COPY CODE
    async function handleCopyCode() {
        if (!pairingCode) return;

        try {
            await navigator.clipboard.writeText(pairingCode);
            setStatus("Copied! Send it over.");
        } catch (err) {
            console.error(err);
            setStatus("Select the code to copy it.");
        }
    }

    // SELECT FILE
    function handleFileSelection(file) {
        if (!file) return;

        setSelectedFile(file);
        setStatus("Looking good. Your file is ready.");
    }

    // DRAG AND DROP
    function handleDrop(event) {
        event.preventDefault();
        setIsDragging(false);

        const file = event.dataTransfer.files?.[0];

        if (file) {
            handleFileSelection(file);
        }
    }

    // SEND FILE
    async function handleSendFile() {
        if (!selectedFile || !isPeerConnected || isSendingFile) return;

        try {
            setIsSendingFile(true);
            setStatus(`Sending ${selectedFile.name}...`);

            await sendFile(selectedFile);

            setStatus("Sent! Your file is on its way.");
        } catch (err) {
            console.error("File transfer error:", err);
            setStatus("That didn't work. Let's try again.");
        } finally {
            setIsSendingFile(false);
        }
    }

    const connectionLabel = isPeerConnected
        ? "CONNECTED"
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

                {/* HEADER */}
                <header className="topbar">
                    <a className="brand" href="/" aria-label="DropLink home">
                        <div className="brand-mark">
                            <Icon name="bolt" size={20} />
                        </div>

                        <span className="brand-name">
                            drop<span>link</span>
                            <span className="brand-period">.</span>
                        </span>
                    </a>

                    <div className="topbar-right">
                        <span className="topbar-caption">
                            A LITTLE SPACE TO SHARE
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
                            <span className="eyebrow-sparkle">
                                <Icon name="sparkle" size={14} />
                            </span>
                            SHARING, MADE SIMPLE
                        </div>

                        <h1>
                            Send it.
                            <br />
                            <span>Don't overthink it.</span>
                        </h1>

                        <p className="hero-description">
                            That photo, that video, that ridiculously large folder.
                            Get it from one device to another without the fuss.
                        </p>

                        <div className="hero-tags">
                            <span>
                                <Icon name="shield" size={15} />
                                Just between you
                            </span>

                            <span>
                                <Icon name="sparkle" size={15} />
                                No account needed
                            </span>
                        </div>

                        <a className="hero-scroll" href="#connect">
                            LET'S GET YOU CONNECTED
                            <span><Icon name="arrow" size={15} /></span>
                        </a>
                    </div>

                    {/* FLOATING ILLUSTRATION */}
                    <div className="hero-art">
                        <div className="art-glow" />
                        <div className="art-orbit orbit-one" />
                        <div className="art-orbit orbit-two" />
                        <div className="art-orbit orbit-three" />

                        <div className="art-spark spark-one">✳</div>
                        <div className="art-spark spark-two">✦</div>
                        <div className="art-spark spark-three">·</div>

                        <div className="art-device art-device-left">
                            <div className="art-device-icon">
                                <Icon name="laptop" size={31} />
                            </div>
                            <span>YOUR DEVICE</span>
                        </div>

                        <div className="art-connection">
                            <span className="art-packet packet-one" />
                            <span className="art-packet packet-two" />
                            <span className="art-packet packet-three" />
                        </div>

                        <div className="art-device art-device-right">
                            <div className="art-device-icon">
                                <Icon name="phone" size={29} />
                            </div>
                            <span>THE OTHER ONE</span>
                        </div>

                        <div className="art-floating-card">
                            <div className="floating-file-icon">
                                <Icon name="file" size={19} />
                            </div>
                            <div>
                                <strong>Something good.</strong>
                                <span>On its way over</span>
                            </div>
                            <span className="floating-check">
                                <Icon name="check" size={13} />
                            </span>
                        </div>

                        <div className="art-caption">
                            <span />
                            GOOD THINGS GO BOTH WAYS
                        </div>
                    </div>
                </section>

                {/* CONNECT */}
                <section className="connection-grid" id="connect">

                    {/* YOUR DEVICE */}
                    <article className="panel device-panel">
                        <div className="panel-top">
                            <div className="panel-kicker">
                                <span className="panel-number">01</span>
                                YOUR SIDE OF THINGS
                            </div>

                            <span className="panel-icon dark-icon">
                                <Icon name="laptop" size={19} />
                            </span>
                        </div>

                        <div className="panel-heading">
                            <h2>
                                Say hello,
                                <br />
                                <span>from this device.</span>
                            </h2>

                            <p>
                                Give this device a name. Something you'll recognise.
                            </p>
                        </div>

                        <div className="device-form">
                            <label htmlFor="device-name">WHAT SHOULD WE CALL IT?</label>

                            <div className="device-input">
                                <Icon name="laptop" size={18} />

                                <input
                                    id="device-name"
                                    type="text"
                                    placeholder="My laptop, maybe?"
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
                                    ? "You're all set"
                                    : isSocketConnecting
                                        ? "One second..."
                                        : "Bring this device online"}

                                <Icon name="arrow" size={17} />
                            </button>
                        </div>

                        <div className="code-card">
                            <div className="code-card-top">
                                <span>YOUR LITTLE SECRET CODE</span>

                                <span className="code-expiry">
                                    {pairingCode
                                        ? `${minutes}:${seconds} LEFT`
                                        : "GOOD FOR 2 MINUTES"}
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
                                        ? "Pass it to the other device."
                                        : "A fresh code whenever you need one."}
                                </span>

                                <Icon name="shield" size={15} />
                            </div>
                        </div>

                        <button
                            className="button button-outline-light"
                            onClick={handleGenerateCode}
                            disabled={!isSocketConnected}
                        >
                            <Icon name="sparkle" size={17} />
                            Make me a pairing code
                        </button>

                        <p className="panel-footnote">
                            Your code is temporary. It disappears after two minutes.
                        </p>
                    </article>

                    {/* JOIN DEVICE */}
                    <article className="panel join-panel">
                        <div className="panel-top">
                            <div className="panel-kicker">
                                <span className="panel-number">02</span>
                                THE OTHER SIDE
                            </div>

                            <span className="panel-icon light-icon">
                                <Icon name="link" size={19} />
                            </span>
                        </div>

                        <div className="panel-heading">
                            <h2>
                                Got a code?
                                <br />
                                <span>Come on in.</span>
                            </h2>

                            <p>
                                Enter the code from your other device.
                                We'll take care of the introduction.
                            </p>
                        </div>

                        <div className="join-form">
                            <label htmlFor="pairing-code">
                                YOUR SIX-DIGIT CODE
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
                                {isPairing ? "Finding your device..." : "Let's connect"}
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
                                        ? "LOOK WHO'S HERE"
                                        : "WHERE THINGS STAND"}
                                </span>

                                <strong>
                                    {isPeerConnected
                                        ? `Together with ${peerName}!`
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
                                Your files go straight to the other device.
                                No account, no upload folder, no extra steps.
                            </p>
                        </div>

                        <div className="join-decoration">
                            <span>YOUR STUFF</span>
                            <span className="decoration-dot" />
                            <span>YOUR DEVICES</span>
                            <span className="decoration-dot" />
                            <span>YOUR WAY</span>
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
                                    THE FUN PART
                                </div>

                                <h2>Okay, let's send something.</h2>

                                <p>
                                    A photo, a document, a video. Whatever
                                    you've got, bring it along.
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
                                id="file-picker"
                                type="file"
                                onChange={(e) => {
                                    handleFileSelection(e.target.files?.[0]);
                                    e.target.value = "";
                                }}
                            />

                            <div className="drop-icon">
                                <Icon
                                    name={selectedFile ? "file" : "folder"}
                                    size={27}
                                />
                            </div>

                            {selectedFile ? (
                                <div className="selected-file-info">
                                    <strong>{selectedFile.name}</strong>
                                    <span>{formatBytes(selectedFile.size)}</span>
                                    <span className="change-file">
                                        Click to pick something else
                                    </span>
                                </div>
                            ) : (
                                <div className="drop-copy">
                                    <strong>Drop your stuff right here.</strong>
                                    <span>
                                        Or <b>browse your files</b> to find something.
                                    </span>
                                    <small>Photos, videos, documents and more.</small>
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
                                    ? `Ready to send to ${peerName}`
                                    : "Your other device isn't here yet"}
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
                                {isSendingFile ? "Sending your file..." : "Send it over"}
                                <Icon name="arrow" size={17} />
                            </button>
                        </div>
                    </article>
                </section>

                {/* FOOTER */}
                <footer className="footer">
                    <div className="footer-brand">
                        <span className="footer-mark">d.</span>
                        <span>A little less hassle. A lot more sharing.</span>
                    </div>

                    <div className="footer-right">
                        <span>MADE FOR YOUR DEVICES</span>
                        <span className="footer-dot" />
                        <span>DROPLINK © 2026</span>
                    </div>
                </footer>
            </div>
        </main>
    );
}

export default App;
