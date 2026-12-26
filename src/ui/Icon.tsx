import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import Check from 'lucide-react-native/icons/check';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import Copy from 'lucide-react-native/icons/copy';
import Download from 'lucide-react-native/icons/download';
import House from 'lucide-react-native/icons/house';
import Info from 'lucide-react-native/icons/info';
import LayoutTemplate from 'lucide-react-native/icons/layout-template';
import Minus from 'lucide-react-native/icons/minus';
import MoveLeft from 'lucide-react-native/icons/move-left';
import MoveRight from 'lucide-react-native/icons/move-right';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import Scissors from 'lucide-react-native/icons/scissors';
import Settings2 from 'lucide-react-native/icons/settings-2';
import Trash from 'lucide-react-native/icons/trash-2';
import Undo from 'lucide-react-native/icons/undo-2';
import X from 'lucide-react-native/icons/x';
import Bookmark from 'lucide-react-native/icons/bookmark';
import Type from 'lucide-react-native/icons/type';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import Palette from 'lucide-react-native/icons/palette';
import Blend from 'lucide-react-native/icons/blend';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import FileMusic from 'lucide-react-native/icons/file-music';
import EyeOff from 'lucide-react-native/icons/eye-off';
import Music from 'lucide-react-native/icons/music';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import Shuffle from 'lucide-react-native/icons/shuffle';
import Star from 'lucide-react-native/icons/star';

import AudioLines from 'lucide-react-native/icons/audio-lines';
import Aperture from 'lucide-react-native/icons/aperture';
import Hand from 'lucide-react-native/icons/hand';
import ImageIcon from 'lucide-react-native/icons/image';
import Film from 'lucide-react-native/icons/film';
import Images from 'lucide-react-native/icons/images';
import Layers from 'lucide-react-native/icons/layers';
import PenLine from 'lucide-react-native/icons/pen-line';
import ScanEye from 'lucide-react-native/icons/scan-eye';
import Smile from 'lucide-react-native/icons/smile';
import MicVocal from 'lucide-react-native/icons/mic-vocal';

import Captions from 'lucide-react-native/icons/captions';
import Camera from 'lucide-react-native/icons/camera';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import Mic from 'lucide-react-native/icons/mic';
import Redo from 'lucide-react-native/icons/redo-2';
import Square from 'lucide-react-native/icons/square';

import Crop from 'lucide-react-native/icons/crop';
import RotateCw from 'lucide-react-native/icons/rotate-cw';
import FlipVertical from 'lucide-react-native/icons/flip-vertical-2';
import Sun from 'lucide-react-native/icons/sun';
import Pipette from 'lucide-react-native/icons/pipette';
import Spline from 'lucide-react-native/icons/spline';
import Brush from 'lucide-react-native/icons/brush';
import Eraser from 'lucide-react-native/icons/eraser';
import Eye from 'lucide-react-native/icons/eye';
import Wand from 'lucide-react-native/icons/wand-sparkles';
import Bandage from 'lucide-react-native/icons/bandage';
import CircleDashed from 'lucide-react-native/icons/circle-dashed';
import SquareSplit from 'lucide-react-native/icons/square-split-horizontal';
import Droplets from 'lucide-react-native/icons/droplets';
import SlidersVertical from 'lucide-react-native/icons/sliders-vertical';
import Triangle from 'lucide-react-native/icons/triangle';
import ClipboardPaste from 'lucide-react-native/icons/clipboard-paste';
import ChartArea from 'lucide-react-native/icons/chart-area';
import LassoSelect from 'lucide-react-native/icons/lasso-select';
import CircleDot from 'lucide-react-native/icons/circle-dot';
import Contrast from 'lucide-react-native/icons/contrast';
import Ruler from 'lucide-react-native/icons/ruler';

import { color } from './theme';

const icons = {
  back: ArrowLeft,
  check: Check,
  left: ChevronLeft,
  right: ChevronRight,
  alert: CircleAlert,
  duplicate: Copy,
  download: Download,
  home: House,
  info: Info,
  templates: LayoutTemplate,
  minus: Minus,
  moveLeft: MoveLeft,
  moveRight: MoveRight,
  pause: Pause,
  play: Play,
  plus: Plus,
  split: Scissors,
  settings: Settings2,
  trash: Trash,
  undo: Undo,
  close: X,
  bookmark: Bookmark,
  captions: Type,
  clip: SlidersHorizontal,
  color: Palette,
  cuts: Blend,
  down: ChevronDown,
  file: FileMusic,
  hide: EyeOff,
  music: Music,
  refresh: RefreshCw,
  shuffle: Shuffle,
  star: Star,
  sound: AudioLines,
  effects: Aperture,
  hand: Hand,
  image: ImageIcon,
  photos: Images,
  film: Film,
  layers: Layers,
  draw: PenLine,
  look: ScanEye,
  emoji: Smile,
  voice: MicVocal,
  subtitles: Captions,
  camera: Camera,
  more: Ellipsis,
  mic: Mic,
  redo: Redo,
  stop: Square,
  crop: Crop,
  rotate: RotateCw,
  flip: FlipVertical,
  light: Sun,
  pick: Pipette,
  curve: Spline,
  brush: Brush,
  erase: Eraser,
  eye: Eye,
  auto: Wand,
  heal: Bandage,
  mask: CircleDashed,
  compare: SquareSplit,
  tint: Droplets,
  mixer: SlidersVertical,
  detail: Triangle,
  paste: ClipboardPaste,
  histogram: ChartArea,
  select: LassoSelect,
  wheels: CircleDot,
  invert: Contrast,
  level: Ruler,
};

export type IconName = keyof typeof icons;

export function Icon({ name, size = 20, tint = color.text, filled }: { name: IconName; size?: number; tint?: string; filled?: boolean }) {
  const Glyph = icons[name];
  return <Glyph size={size} color={tint} strokeWidth={1.75} fill={filled ? tint : 'none'} />;
}
