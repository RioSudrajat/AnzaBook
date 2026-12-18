import {
  Atom,
  BookOpen,
  Brain,
  Clock,
  Cpu,
  Feather,
  Film,
  Globe,
  GraduationCap,
  Hash,
  Heart,
  Landmark,
  Lightbulb,
  Palette,
  Rocket,
  Scale,
  TrendingUp,
  Wallet,
} from "lucide-react";

type FeedTopicIconProps = {
  iconKey?: string | null;
  className?: string;
};

export function FeedTopicIcon({
  iconKey,
  className = "size-4 shrink-0",
}: FeedTopicIconProps) {
  switch (iconKey) {
    case "cpu":
      return <Cpu className={className} aria-hidden="true" />;
    case "rocket":
      return <Rocket className={className} aria-hidden="true" />;
    case "lightbulb":
      return <Lightbulb className={className} aria-hidden="true" />;
    case "book-open":
      return <BookOpen className={className} aria-hidden="true" />;
    case "landmark":
      return <Landmark className={className} aria-hidden="true" />;
    case "atom":
      return <Atom className={className} aria-hidden="true" />;
    case "brain":
      return <Brain className={className} aria-hidden="true" />;
    case "feather":
      return <Feather className={className} aria-hidden="true" />;
    case "trending-up":
      return <TrendingUp className={className} aria-hidden="true" />;
    case "scale":
      return <Scale className={className} aria-hidden="true" />;
    case "globe":
      return <Globe className={className} aria-hidden="true" />;
    case "graduation-cap":
      return <GraduationCap className={className} aria-hidden="true" />;
    case "palette":
      return <Palette className={className} aria-hidden="true" />;
    case "wallet":
      return <Wallet className={className} aria-hidden="true" />;
    case "clock":
      return <Clock className={className} aria-hidden="true" />;
    case "heart":
      return <Heart className={className} aria-hidden="true" />;
    case "film":
      return <Film className={className} aria-hidden="true" />;
    default:
      return <Hash className={className} aria-hidden="true" />;
  }
}
