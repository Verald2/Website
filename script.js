// === LISTA UTWORÓW ===
const TRACKS = [
    { src: "./MUSIC/Deftones-Change.mp3", title: "Deftones - Change (In the House of Flies)" },
    { src: "./MUSIC/OXYGEN.mp3", title: "Porch Light - Oxygen" },
    { src: "./MUSIC/Soundgarden-Black_Hole_Sun.mp3", title: "Soundgarden - Black Hole Sun" },
    { src: "./MUSIC/VIOLENT_VIRA-I_Dont_Care.mp3", title: "VIOLENT VIRA - I Don't Care" },
    { src: "./MUSIC/Pantera-This_Love.mp3", title: "Pantera - This Love" }
];

// === FUNKCJE POMOCNICZE (tasowanie playlisty, format czasu, localStorage) ===
const shuffleTracks = (list) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};

const formatTime = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const readStorage = (key, fallback) => {
    try {
        const value = localStorage.getItem(key);
        return value !== null ? value : fallback;
    } catch {
        return fallback;
    }
};

const writeStorage = (key, value) => {
    try {
        localStorage.setItem(key, String(value));
    } catch {
    }
};

document.addEventListener("DOMContentLoaded", () => {
    // === POBRANIE ELEMENTÓW DOM ===
    const entryGate = document.getElementById("entryGate");
    const entryBtn = document.getElementById("entryBtn");
    const mainContent = document.getElementById("mainContent");
    const profileCard = document.getElementById("profileCard");
    const profileImg = document.getElementById("profileImg");
    const avatarFrame = profileImg?.closest(".avatar-frame");

    const audio = document.getElementById("audioElement");
    const audioTitle = document.getElementById("audioTitle");
    const eqBars = document.getElementById("eqBars");
    const playPauseBtn = document.getElementById("playPauseBtn");
    const playPauseIcon = document.getElementById("playPauseIcon");
    const prevBtn = document.getElementById("prevBtn");
    const nextBtn = document.getElementById("nextBtn");
    const muteBtn = document.getElementById("muteBtn");
    const volumeIcon = document.getElementById("volumeIcon");
    const volumeSlider = document.getElementById("volumeSlider");
    const seekSlider = document.getElementById("seekSlider");
    const currentTimeEl = document.getElementById("currentTime");
    const durationTimeEl = document.getElementById("durationTime");
    const queueToggle = document.getElementById("queueToggle");
    const tracklistDrawer = document.getElementById("tracklistDrawer");
    const projectsToggle = document.getElementById("projectsToggle");
    const projectsDrawer = document.getElementById("projectsDrawer");

    // === STAN ODTWARZACZA I USTAWIENIA ANIMACJI ===
    const playlist = shuffleTracks(TRACKS);
    let trackIndex = 0;
    let hasEntered = false;
    let isSeeking = false;
    let isAudioPlaying = false;

    const MAX_SPIN_DEG_PER_SEC = 72; // 5 s na obrót przy 100% głośności (10 s przy 50%)
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointerQuery = window.matchMedia("(pointer: fine)");
    let avatarAngle = 0;
    let spinRafId = null;
    let lastSpinTimestamp = 0;

    // === ANALIZATOR AUDIO (reakcja tła i poświaty na muzykę, z fallbackiem dla file://) ===
    let audioCtx = null;
    let analyser = null;
    let frequencyData = null;
    let audioEnergy = 0;
    let audioSourceConnected = false;

    const initAudioAnalyser = () => {
        if (audioSourceConnected) {
            if (audioCtx && audioCtx.state === "suspended") {
                audioCtx.resume().catch(() => {});
            }
            return;
        }

        const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!isHttp || !AudioContextClass) return;

        try {
            audioCtx = new AudioContextClass();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 128;
            analyser.smoothingTimeConstant = 0.82;

            const source = audioCtx.createMediaElementSource(audio);
            source.connect(analyser);
            analyser.connect(audioCtx.destination);

            frequencyData = new Uint8Array(analyser.frequencyBinCount);
            audioSourceConnected = true;

            if (audioCtx.state === "suspended") {
                audioCtx.resume().catch(() => {});
            }
        } catch (err) {
            console.warn("Web Audio analyser unavailable, using fallback pulse:", err);
            audioCtx = null;
            analyser = null;
            frequencyData = null;
        }
    };

    const sampleAudioEnergy = (timeMs) => {
        if (!isAudioPlaying || audio.muted || audio.volume <= 0) {
            audioEnergy += (0 - audioEnergy) * 0.12;
        } else if (analyser && frequencyData) {
            analyser.getByteFrequencyData(frequencyData);
            let sum = 0;
            const binCount = Math.min(12, frequencyData.length);
            for (let i = 0; i < binCount; i += 1) {
                sum += frequencyData[i];
            }
            const raw = sum / (binCount * 255);
            audioEnergy += (raw - audioEnergy) * 0.22;
        } else {
            const pulse = 0.2 + 0.14 * Math.sin(timeMs * 0.0042) + 0.06 * Math.sin(timeMs * 0.0095);
            const target = pulse * audio.volume;
            audioEnergy += (target - audioEnergy) * 0.1;
        }

        document.documentElement.style.setProperty("--audio-energy", audioEnergy.toFixed(3));
        return audioEnergy;
    };

    // === ANIMOWANE TŁO: POLE GWIAZD I SPADAJĄCE GWIAZDY (CANVAS) ===
    const starCanvas = document.getElementById("starfieldCanvas");
    const starCtx = starCanvas?.getContext("2d");
    const STAR_COLORS = [
        [255, 255, 255],
        [224, 231, 255],
        [191, 219, 254],
        [165, 180, 252],
        [125, 211, 252],
        [253, 230, 138],
    ];

    let stars = [];
    let meteors = [];
    let starWidth = 0;
    let starHeight = 0;
    let starDpr = 1;
    let starRafId = null;
    let nextMeteorTime = 0;
    const pointerPos = { x: 0, y: 0, targetX: 0, targetY: 0, active: false };

    const createStar = () => {
        const depth = Math.random();
        const isHero = depth > 0.92;
        const color = STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)];
        return {
            x: Math.random() * starWidth,
            y: Math.random() * starHeight,
            depth: 0.25 + depth * 0.95,
            radius: isHero ? 1.5 + Math.random() * 0.9 : 0.45 + depth * 1.15,
            alpha: 0.25 + Math.random() * 0.65,
            twinkleSpeed: 0.0008 + Math.random() * 0.0022,
            twinklePhase: Math.random() * Math.PI * 2,
            driftX: (Math.random() - 0.5) * 0.025,
            driftY: -0.015 - depth * 0.045,
            color,
            isHero,
        };
    };

    const spawnMeteor = () => {
        const startX = starWidth * (0.15 + Math.random() * 0.75);
        const startY = starHeight * (0.05 + Math.random() * 0.35);
        const angle = (Math.PI / 6) + Math.random() * (Math.PI / 6);
        const speed = 10 + Math.random() * 6;
        meteors.push({
            x: startX,
            y: startY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            length: 90 + Math.random() * 70,
            life: 0,
            maxLife: 34 + Math.random() * 18,
        });
    };

    const resizeStarfield = () => {
        if (!starCanvas || !starCtx) return;
        starWidth = window.innerWidth;
        starHeight = window.innerHeight;
        starDpr = Math.min(window.devicePixelRatio || 1, 2);

        starCanvas.width = Math.floor(starWidth * starDpr);
        starCanvas.height = Math.floor(starHeight * starDpr);
        starCtx.setTransform(starDpr, 0, 0, starDpr, 0, 0);

        const targetCount = Math.min(190, Math.max(75, Math.floor((starWidth * starHeight) / 9500)));
        stars = Array.from({ length: targetCount }, createStar);
    };

    const drawStarfieldFrame = (timeMs, animate = true) => {
        if (!starCtx) return;
        const energy = animate ? sampleAudioEnergy(timeMs) : 0;

        starCtx.clearRect(0, 0, starWidth, starHeight);

        if (animate && pointerPos.active) {
            pointerPos.x += (pointerPos.targetX - pointerPos.x) * 0.06;
            pointerPos.y += (pointerPos.targetY - pointerPos.y) * 0.06;
        }

        const parallaxX = pointerPos.active ? ((pointerPos.x / Math.max(1, starWidth)) - 0.5) * -28 : 0;
        const parallaxY = pointerPos.active ? ((pointerPos.y / Math.max(1, starHeight)) - 0.5) * -28 : 0;
        const speedBoost = 1 + energy * 1.4;

        const constellationCandidates = [];

        for (let i = 0; i < stars.length; i += 1) {
            const star = stars[i];
            if (animate) {
                star.x += star.driftX * speedBoost;
                star.y += star.driftY * speedBoost;

                if (star.y < -10) star.y = starHeight + 10;
                if (star.x < -10) star.x = starWidth + 10;
                if (star.x > starWidth + 10) star.x = -10;
            }

            const sx = star.x + parallaxX * star.depth;
            const sy = star.y + parallaxY * star.depth;
            const twinkle = animate
                ? 0.62 + 0.38 * Math.sin(timeMs * star.twinkleSpeed + star.twinklePhase)
                : 0.85;
            const alpha = Math.min(1, star.alpha * twinkle + energy * 0.16 * star.depth);
            const [r, g, b] = star.color;

            starCtx.beginPath();
            starCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
            starCtx.arc(sx, sy, star.radius, 0, Math.PI * 2);
            starCtx.fill();

            if (star.isHero) {
                const flareSize = star.radius * (3.2 + energy * 1.8);
                starCtx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.38).toFixed(3)})`;
                starCtx.lineWidth = 0.75;
                starCtx.beginPath();
                starCtx.moveTo(sx - flareSize, sy);
                starCtx.lineTo(sx + flareSize, sy);
                starCtx.moveTo(sx, sy - flareSize);
                starCtx.lineTo(sx, sy + flareSize);
                starCtx.stroke();
            }

            if (animate && pointerPos.active && finePointerQuery.matches) {
                const dx = sx - pointerPos.x;
                const dy = sy - pointerPos.y;
                const distSq = dx * dx + dy * dy;
                if (distSq < 150 * 150) {
                    const dist = Math.sqrt(distSq);
                    const lineAlpha = (1 - dist / 150) * 0.22;
                    starCtx.strokeStyle = `rgba(165, 180, 252, ${lineAlpha.toFixed(3)})`;
                    starCtx.lineWidth = 0.7;
                    starCtx.beginPath();
                    starCtx.moveTo(sx, sy);
                    starCtx.lineTo(pointerPos.x, pointerPos.y);
                    starCtx.stroke();
                    constellationCandidates.push({ sx, sy, dist });
                }
            }
        }

        for (let i = 0; i < constellationCandidates.length; i += 1) {
            for (let j = i + 1; j < constellationCandidates.length; j += 1) {
                const a = constellationCandidates[i];
                const b = constellationCandidates[j];
                const dx = a.sx - b.sx;
                const dy = a.sy - b.sy;
                const d = Math.hypot(dx, dy);
                if (d < 95) {
                    const alpha = (1 - d / 95) * 0.18;
                    starCtx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
                    starCtx.lineWidth = 0.6;
                    starCtx.beginPath();
                    starCtx.moveTo(a.sx, a.sy);
                    starCtx.lineTo(b.sx, b.sy);
                    starCtx.stroke();
                }
            }
        }

        if (animate) {
            if (nextMeteorTime === 0) {
                nextMeteorTime = timeMs + 2800 + Math.random() * 3500;
            } else if (timeMs >= nextMeteorTime) {
                spawnMeteor();
                nextMeteorTime = timeMs + 4200 + Math.random() * 5200;
            }

            for (let i = meteors.length - 1; i >= 0; i -= 1) {
                const m = meteors[i];
                m.x += m.vx;
                m.y += m.vy;
                m.life += 1;

                const progress = Math.min(1, m.life / m.maxLife);
                const fade = Math.max(0, progress < 0.2 ? progress / 0.2 : 1 - (progress - 0.2) / 0.8);
                const mag = Math.hypot(m.vx, m.vy) || 1;
                const tailX = m.x - (m.vx / mag) * m.length;
                const tailY = m.y - (m.vy / mag) * m.length;

                const grad = starCtx.createLinearGradient(m.x, m.y, tailX, tailY);
                grad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * fade).toFixed(3)})`);
                grad.addColorStop(0.35, `rgba(165, 180, 252, ${(0.45 * fade).toFixed(3)})`);
                grad.addColorStop(1, "rgba(56, 189, 248, 0)");

                starCtx.strokeStyle = grad;
                starCtx.lineWidth = 1.6;
                starCtx.beginPath();
                starCtx.moveTo(m.x, m.y);
                starCtx.lineTo(tailX, tailY);
                starCtx.stroke();

                if (m.life >= m.maxLife) {
                    meteors.splice(i, 1);
                }
            }
        }
    };

    const tickStarfield = (timeMs) => {
        if (document.hidden || reducedMotionQuery.matches) {
            starRafId = null;
            return;
        }
        drawStarfieldFrame(timeMs, true);
        starRafId = requestAnimationFrame(tickStarfield);
    };

    const syncStarfield = () => {
        if (!starCanvas || !starCtx) return;
        if (reducedMotionQuery.matches) {
            if (starRafId !== null) {
                cancelAnimationFrame(starRafId);
                starRafId = null;
            }
            meteors = [];
            drawStarfieldFrame(0, false);
            return;
        }

        if (!document.hidden && starRafId === null) {
            starRafId = requestAnimationFrame(tickStarfield);
        }
    };

    if (starCanvas && starCtx) {
        resizeStarfield();
        syncStarfield();
        window.addEventListener("resize", () => {
            resizeStarfield();
            if (reducedMotionQuery.matches) {
                drawStarfieldFrame(0, false);
            }
        });
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) {
                if (starRafId !== null) {
                    cancelAnimationFrame(starRafId);
                    starRafId = null;
                }
            } else {
                syncStarfield();
            }
        });
        if (finePointerQuery.matches) {
            window.addEventListener("pointermove", (event) => {
                pointerPos.targetX = event.clientX;
                pointerPos.targetY = event.clientY;
                if (!pointerPos.active) {
                    pointerPos.x = event.clientX;
                    pointerPos.y = event.clientY;
                    pointerPos.active = true;
                }
            });
            document.documentElement.addEventListener("mouseleave", () => {
                pointerPos.active = false;
            });
        }
    }

    // === OBRACANIE AWATARA Z PRĘDKOŚCIĄ ZALEŻNĄ OD GŁOŚNOŚCI ===
    const getEffectiveVolume = () => (audio.muted ? 0 : audio.volume);

    const stopAvatarSpin = () => {
        if (spinRafId !== null) {
            cancelAnimationFrame(spinRafId);
            spinRafId = null;
        }
        lastSpinTimestamp = 0;
    };

    const tickAvatarSpin = (timestamp) => {
        const effectiveVol = getEffectiveVolume();
        if (!isAudioPlaying || effectiveVol <= 0 || reducedMotionQuery.matches || !avatarFrame) {
            stopAvatarSpin();
            return;
        }

        if (lastSpinTimestamp !== 0) {
            const dt = Math.min((timestamp - lastSpinTimestamp) / 1000, 0.1);
            avatarAngle = (avatarAngle + dt * effectiveVol * MAX_SPIN_DEG_PER_SEC) % 360;
            avatarFrame.style.setProperty("--avatar-angle", `${avatarAngle.toFixed(2)}deg`);
        }

        lastSpinTimestamp = timestamp;
        spinRafId = requestAnimationFrame(tickAvatarSpin);
    };

    const syncAvatarSpin = () => {
        if (!avatarFrame) return;
        if (reducedMotionQuery.matches) {
            stopAvatarSpin();
            avatarAngle = 0;
            avatarFrame.style.removeProperty("--avatar-angle");
            return;
        }

        if (isAudioPlaying && getEffectiveVolume() > 0) {
            if (spinRafId === null) {
                lastSpinTimestamp = 0;
                spinRafId = requestAnimationFrame(tickAvatarSpin);
            }
        } else {
            stopAvatarSpin();
        }
    };

    reducedMotionQuery.addEventListener?.("change", () => {
        syncAvatarSpin();
        syncStarfield();
    });

    if (profileImg && avatarFrame) {
        profileImg.addEventListener("error", () => {
            avatarFrame.classList.add("is-fallback");
        });
        if (profileImg.complete && profileImg.naturalWidth === 0) {
            avatarFrame.classList.add("is-fallback");
        }
    }

    // === ZAPISANA GŁOŚNOŚĆ, UI ODTWARZACZA I GENEROWANIE TRACKLISTY ===
    const savedVolume = Number.parseFloat(readStorage("verald_volume", "0.7"));
    const initialVolume = Number.isFinite(savedVolume)
        ? Math.min(1, Math.max(0, savedVolume))
        : 0.7;
    const initialMuted = readStorage("verald_muted", "false") === "true";

    audio.volume = initialVolume;
    audio.muted = initialMuted;
    volumeSlider.value = String(initialVolume);

    const setSliderProgress = (slider, percent) => {
        const clamped = Math.min(100, Math.max(0, percent));
        slider.style.setProperty("--progress", `${clamped}%`);
    };

    const updateVolumeUI = () => {
        const effectiveVol = getEffectiveVolume();
        setSliderProgress(volumeSlider, effectiveVol * 100);
        syncAvatarSpin();

        volumeIcon.className = "fa-solid";
        if (audio.muted || audio.volume === 0) {
            volumeIcon.classList.add("fa-volume-xmark");
            muteBtn.setAttribute("aria-label", "Unmute audio");
        } else if (audio.volume < 0.5) {
            volumeIcon.classList.add("fa-volume-low");
            muteBtn.setAttribute("aria-label", "Mute audio");
        } else {
            volumeIcon.classList.add("fa-volume-high");
            muteBtn.setAttribute("aria-label", "Mute audio");
        }
    };

    const updatePlaybackUI = (isPlaying) => {
        isAudioPlaying = isPlaying;
        playPauseIcon.className = isPlaying ? "fa-solid fa-pause" : "fa-solid fa-play";
        playPauseBtn.setAttribute("aria-label", isPlaying ? "Pause" : "Play");
        eqBars.classList.toggle("is-playing", isPlaying);
        avatarFrame?.classList.toggle("is-playing", isPlaying);
        syncAvatarSpin();

        const currentTrack = playlist[trackIndex];
        document.title = isPlaying && currentTrack
            ? `♪ ${currentTrack.title} · Verald`
            : "Verald";
    };

    const renderTracklist = () => {
        tracklistDrawer.replaceChildren();
        playlist.forEach((track, idx) => {
            const li = document.createElement("li");
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "track-item";
            if (idx === trackIndex) {
                btn.classList.add("is-current");
                btn.setAttribute("aria-current", "true");
            }

            const nameSpan = document.createElement("span");
            nameSpan.className = "track-item-name";
            nameSpan.textContent = track.title;

            const indexSpan = document.createElement("span");
            indexSpan.className = "track-item-index";
            indexSpan.textContent = `${idx + 1}/${playlist.length}`;

            btn.append(nameSpan, indexSpan);
            btn.addEventListener("click", () => {
                loadTrack(idx, true);
            });

            li.appendChild(btn);
            tracklistDrawer.appendChild(li);
        });
    };

    // === ŁADOWANIE I ODTWARZANIE UTWORÓW ===
    const playAudio = () => {
        initAudioAnalyser();
        const playPromise = audio.play();
        if (playPromise !== undefined) {
            playPromise.catch((error) => {
                console.warn("Audio playback was prevented:", error);
                updatePlaybackUI(false);
            });
        }
    };

    const loadTrack = (idx, autoplay = false) => {
        trackIndex = ((idx % playlist.length) + playlist.length) % playlist.length;
        const track = playlist[trackIndex];

        audio.src = track.src;
        audioTitle.textContent = track.title;
        currentTimeEl.textContent = "0:00";
        durationTimeEl.textContent = "0:00";
        seekSlider.value = "0";
        setSliderProgress(seekSlider, 0);

        audio.load();
        renderTracklist();

        if (autoplay) {
            playAudio();
        } else {
            updatePlaybackUI(false);
        }
    };

    updateVolumeUI();
    audioTitle.textContent = playlist[0].title;
    renderTracklist();

    // === EKRAN WEJŚCIOWY ("Click to enter...") ===
    const enterSite = () => {
        if (hasEntered) return;
        hasEntered = true;

        entryGate.classList.add("is-leaving");
        entryGate.setAttribute("aria-hidden", "true");
        mainContent.classList.remove("is-hidden");
        mainContent.classList.add("is-visible");
        mainContent.setAttribute("aria-hidden", "false");

        loadTrack(0, true);
    };

    entryBtn.addEventListener("click", enterSite);
    entryGate.addEventListener("click", (event) => {
        if (event.target === entryGate) {
            enterSite();
        }
    });

    // === STEROWANIE ODTWARZACZEM (play/pause, prev/next, mute, głośność, seek) ===
    playPauseBtn.addEventListener("click", () => {
        if (!audio.src) {
            loadTrack(trackIndex, true);
            return;
        }
        if (audio.paused) {
            playAudio();
        } else {
            audio.pause();
        }
    });

    prevBtn.addEventListener("click", () => {
        if (audio.currentTime > 3) {
            audio.currentTime = 0;
            playAudio();
        } else {
            loadTrack(trackIndex - 1, true);
        }
    });

    nextBtn.addEventListener("click", () => {
        loadTrack(trackIndex + 1, true);
    });

    muteBtn.addEventListener("click", () => {
        audio.muted = !audio.muted;
        writeStorage("verald_muted", audio.muted);
        updateVolumeUI();
    });

    volumeSlider.addEventListener("input", (event) => {
        const val = Number.parseFloat(event.target.value);
        audio.volume = val;
        if (val > 0 && audio.muted) {
            audio.muted = false;
            writeStorage("verald_muted", false);
        }
        writeStorage("verald_volume", val);
        updateVolumeUI();
    });

    seekSlider.addEventListener("input", (event) => {
        isSeeking = true;
        const percent = Number.parseFloat(event.target.value);
        setSliderProgress(seekSlider, percent);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
            currentTimeEl.textContent = formatTime((percent / 100) * audio.duration);
        }
    });

    seekSlider.addEventListener("change", (event) => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
            const percent = Number.parseFloat(event.target.value);
            audio.currentTime = (percent / 100) * audio.duration;
        }
        isSeeking = false;
    });

    // === ROZWIJANA LISTA UTWORÓW I SEKCJA "OTHER PROJECTS" ===
    queueToggle.addEventListener("click", () => {
        const isOpen = !tracklistDrawer.hidden;
        tracklistDrawer.hidden = isOpen;
        queueToggle.classList.toggle("is-active", !isOpen);
        queueToggle.setAttribute("aria-expanded", String(!isOpen));
    });

    if (projectsToggle && projectsDrawer) {
        projectsToggle.addEventListener("click", () => {
            const isOpen = projectsDrawer.classList.toggle("is-open");
            projectsToggle.classList.toggle("is-open", isOpen);
            projectsToggle.setAttribute("aria-expanded", String(isOpen));
            projectsDrawer.setAttribute("aria-hidden", String(!isOpen));
            projectsDrawer.inert = !isOpen;
        });
    }


    // === ZDARZENIA AUDIO (play, pause, metadane, postęp, koniec utworu) ===
    audio.addEventListener("play", () => {
        wasPausedByUnfocus = false;
        updatePlaybackUI(true);
    });
    audio.addEventListener("pause", () => updatePlaybackUI(false));

    audio.addEventListener("loadedmetadata", () => {
        durationTimeEl.textContent = formatTime(audio.duration);
    });

    audio.addEventListener("timeupdate", () => {
        if (isSeeking || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
        const percent = (audio.currentTime / audio.duration) * 100;
        seekSlider.value = String(percent);
        setSliderProgress(seekSlider, percent);
        currentTimeEl.textContent = formatTime(audio.currentTime);
    });

    audio.addEventListener("ended", () => {
        loadTrack(trackIndex + 1, true);
    });

    // === AUTOMATYCZNA PAUZA I WZNOWIENIE PRZY UTRACIE / ODZYSKANIU FOKUSU ===
    let wasPausedByUnfocus = false;

    const pauseAudioOnUnfocus = () => {
        if (!audio.paused) {
            wasPausedByUnfocus = true;
            audio.pause();
        }
    };

    const resumeAudioOnFocus = () => {
        if (wasPausedByUnfocus && hasEntered && !document.hidden && document.hasFocus()) {
            wasPausedByUnfocus = false;
            playAudio();
        }
    };

    window.addEventListener("blur", pauseAudioOnUnfocus);
    window.addEventListener("focus", resumeAudioOnFocus);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            pauseAudioOnUnfocus();
        } else {
            resumeAudioOnFocus();
        }
    });

    // === SKRÓT KLAWISZOWY (SPACJA = PLAY/PAUSE) ===
    document.addEventListener("keydown", (event) => {
        if (!hasEntered || event.code !== "Space") return;
        if (event.target !== document.body) return;
        event.preventDefault();
        playPauseBtn.click();
    });

    // === EFEKT POŚWIATY PODĄŻAJĄCEJ ZA KURSOREM NA KARCIE ===
    if (profileCard && finePointerQuery.matches) {
        profileCard.addEventListener("pointermove", (event) => {
            const rect = profileCard.getBoundingClientRect();
            const x = ((event.clientX - rect.left) / rect.width) * 100;
            const y = ((event.clientY - rect.top) / rect.height) * 100;
            profileCard.style.setProperty("--mouse-x", `${x.toFixed(1)}%`);
            profileCard.style.setProperty("--mouse-y", `${y.toFixed(1)}%`);
        });
    }
});
