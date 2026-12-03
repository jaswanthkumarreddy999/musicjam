// Word pools for typing games, grouped by difficulty.
const easy = `
apple beat bass bird blue boat bold cake calm cat chill clap cool cozy dance
deep disc drum duet echo epic fast fire flow fly free fun glow gold groove
happy heart hit hop jam jazz joy jump keys kick king lime live loop loud love
lyric mic mint mix mood moon neon note oak ocean pace party piano play pop
pulse quick rain ray riff rock rose rush sing sky snap solo song soul star
sun sync tape tempo track tune vibe vinyl voice wave wild wind yes zen zoom
`.trim().split(/\s+/);

const medium = `
acoustic airwaves amplify anthem backbeat ballad battle blaster bridge
cassette chorus concert crescendo cymbals decibel discord encore falsetto
festival fiddle frequency guitar harmony headphones highway jukebox karaoke
keyboard lullaby melody metronome microphone midnight mixtape momentum
orchestra overdrive playlist podcast quartet radiant record remix rhythm
rocket saxophone serenade shuffle signal silence skyline speaker spotlight
stadium stereo stream studio subwoofer sunshine symphony tambourine thunder
trumpet turntable ukulele velocity violin volume whistle
`.trim().split(/\s+/);

const hard = `
accordion acoustically amphitheater arrangement articulation background
choreography collaboration composition counterpoint crossfade
documentary electronica enthusiastic equalizer extraordinary
harmonica improvisation instrumental kaleidoscope lightning
masterpiece mesmerizing multitrack orchestration percussionist
phenomenal philharmonic polyrhythm quintessential reverberation
saxophonist spectacular synchronize synthesizer syncopation
synesthesia transcendent unbelievable vibraphone xylophone
`.trim().split(/\s+/);

module.exports = { easy, medium, hard, mixed: [...easy, ...medium, ...hard] };
