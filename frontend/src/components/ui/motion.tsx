
import { useMemo, type ReactNode } from "react";
import {
  Platform,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  ReduceMotion,
} from "react-native-reanimated";
import { useReducedMotionPreference } from "@/hooks/use-reduced-motion";

export function Appear({
  children,
  style,
  delay = 0,
  slide = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  slide?: boolean;
}) {
  const reduced = useReducedMotionPreference();

  const animation = useMemo(() => {
    const builder = slide
      ? FadeInDown.duration(170).withInitialValues({
          opacity: 0,
          transform: [{ translateY: 5 }],
        })
      : FadeIn.duration(130);

    return builder.delay(delay).reduceMotion(ReduceMotion.System);
  }, [delay, slide]);

  // Evita problemas de renderizado en el navegador.
  if (Platform.OS === "web") {
    return <View style={style}>{children}</View>;
  }

  // Mantiene las animaciones originales en Android e iOS.
  return (
    <Animated.View
      style={style}
      entering={reduced ? undefined : animation}
    >
      {children}
    </Animated.View>
  );
}
