import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_~>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useVoice({
  voiceURI,
  speechRate = 1.0,
  onTranscript,
}: {
  voiceURI?: string;
  speechRate?: number;
  onTranscript?: (text: string) => void;
}) {
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sttSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      setVoices(available);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Voice input is not supported in this browser. Try Chrome, Edge, or Safari.');
      return;
    }

    setSpeechError(null);
    stopListening();

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = navigator.language || 'en-US';

      recognition.onresult = (event) => {
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal && result[0]?.transcript) {
            finalChunk += `${result[0].transcript} `;
          }
        }
        const trimmed = finalChunk.trim();
        if (trimmed && onTranscript) {
          onTranscript(trimmed);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setSpeechError('Microphone permission denied. Enable microphone access in your browser settings.');
        } else if (event.error === 'no-speech') {
          setSpeechError('No speech detected. Try speaking closer to your microphone.');
        } else if (event.error !== 'aborted') {
          setSpeechError(`Voice recognition error: ${event.error}.`);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setSpeechError('Could not start microphone recording. Check browser permissions.');
      setIsListening(false);
    }
  }, [onTranscript, stopListening]);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setSpeakingMessageId(null);
    setIsPaused(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (messageId: string, markdownText: string) => {
      if (!ttsSupported) {
        setSpeechError('Text-to-speech is not supported in this browser.');
        return;
      }

      if (speakingMessageId === messageId) {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          setIsPaused(false);
        } else if (window.speechSynthesis.speaking) {
          window.speechSynthesis.pause();
          setIsPaused(true);
        }
        return;
      }

      window.speechSynthesis.cancel();
      const plain = stripMarkdownForSpeech(markdownText);
      if (!plain) return;

      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.rate = Math.min(2.0, Math.max(0.5, speechRate || 1.0));
      if (voiceURI) {
        const match = voices.find((v) => v.voiceURI === voiceURI);
        if (match) utterance.voice = match;
      }

      utterance.onend = () => {
        setSpeakingMessageId(null);
        setIsPaused(false);
      };
      utterance.onerror = () => {
        setSpeakingMessageId(null);
        setIsPaused(false);
      };

      setSpeakingMessageId(messageId);
      setIsPaused(false);
      window.speechSynthesis.speak(utterance);
    },
    [speakingMessageId, speechRate, ttsSupported, voiceURI, voices]
  );

  return {
    sttSupported,
    ttsSupported,
    isListening,
    speechError,
    clearSpeechError: () => setSpeechError(null),
    voices,
    speakingMessageId,
    isPaused,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
