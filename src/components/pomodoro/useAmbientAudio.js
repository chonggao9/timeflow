import { useCallback, useEffect, useRef } from 'react';
import { Audio } from 'expo-av';

const AMBIENT_SOUND_FILES = {
  rain: require('../../../assets/sounds/rain.mp3'),
  forest: require('../../../assets/sounds/forest.mp3'),
  ocean: require('../../../assets/sounds/ocean.mp3'),
  fire: require('../../../assets/sounds/fire.mp3'),
  cafe: require('../../../assets/sounds/cafe.mp3'),
  train: require('../../../assets/sounds/train.mp3'),
  stream: require('../../../assets/sounds/stream.mp3'),
};

export function useAmbientAudio(ambient) {
  const soundRef = useRef(null);
  const playReqIdRef = useRef(0);

  const playAmbientSound = useCallback(async (key) => {
    const reqId = ++playReqIdRef.current;

    if (soundRef.current) {
      const prev = soundRef.current;
      soundRef.current = null;
      await prev.stopAsync().catch(() => {});
      await prev.unloadAsync().catch(() => {});
    }

    if (reqId !== playReqIdRef.current || key === 'none' || !AMBIENT_SOUND_FILES[key]) return;

    try {
      const { sound } = await Audio.Sound.createAsync(
        AMBIENT_SOUND_FILES[key],
        {
          shouldPlay: false,
          isLooping: true,
          volume: 0.7,
        }
      );
      if (reqId !== playReqIdRef.current) {
        await sound.stopAsync().catch(() => {});
        await sound.unloadAsync().catch(() => {});
        return;
      }
      soundRef.current = sound;
      await sound.playAsync();
    } catch (err) {}
  }, []);

  const stopAmbientSound = useCallback(async () => {
    playReqIdRef.current++;
    if (soundRef.current) {
      const cur = soundRef.current;
      soundRef.current = null;
      await cur.stopAsync().catch(() => {});
      await cur.unloadAsync().catch(() => {});
    }
  }, []);

  useEffect(() => {
    Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: true,
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});

    return () => {
      stopAmbientSound();
    };
  }, [stopAmbientSound]);

  const resumeAmbientSound = useCallback(() => playAmbientSound(ambient), [ambient, playAmbientSound]);
  return { playAmbientSound, stopAmbientSound, pauseAmbientSound: stopAmbientSound, resumeAmbientSound };
}
