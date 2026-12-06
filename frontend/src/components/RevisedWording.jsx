import { changedAnswerParts } from '../practice';

export default function RevisedWording({ original, revised }) {
  return changedAnswerParts(original, revised).map(({ text, changed }, index) =>
    changed ? <mark key={index}>{text}</mark> : text);
}
