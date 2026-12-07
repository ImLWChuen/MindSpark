/**
 * Safe Web Speech API wrapper for optional learner audio prompts.
 * Always respects the student's `audioEnabled` preference.
 */
export function speakPrompt(text: string, audioEnabled: boolean): void {
    if (!audioEnabled || !text.trim()) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.9; // Slightly slower, calm pacing for learners
        utterance.pitch = 1;
        window.speechSynthesis.speak(utterance);
    } catch {
        // Ignore browser speech synthesis failures so gameplay never blocks
    }
}

export function stopSpeech(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
        window.speechSynthesis.cancel();
    } catch {
        // Ignore
    }
}