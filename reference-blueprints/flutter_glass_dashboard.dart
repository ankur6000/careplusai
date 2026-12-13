// CarePlus AI — Flutter 3.50 (Dart 3.14 / Material 3 + Impeller) Frosted Glass & Glowing Dashboard Reference
// Targets Android, iOS, Web (Wasm) & Desktop at 60/120fps without nested BackdropFilter layers.

import 'dart:math' as math;
import 'dart:ui';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';

enum CarePlusAuroraTheme { obsidianTeal, pearlCyan }

class AuroraMeshBackground extends StatelessWidget {
  final CarePlusAuroraTheme theme;
  final Widget child;

  const AuroraMeshBackground({
    super.key,
    required this.theme,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = theme == CarePlusAuroraTheme.obsidianTeal;
    return Container(
      decoration: BoxDecoration(
        gradient: RadialGradient(
          center: const Alignment(-0.7, -0.8),
          radius: 1.4,
          colors: isDark
              ? const [Color(0xFF0A2A36), Color(0xFF061621), Color(0xFF040E17)]
              : const [Color(0xFFE0F7FA), Color(0xFFF0FDFA), Color(0xFFEFF6FF)],
        ),
      ),
      child: child,
    );
  }
}

/// Single-layer Frosted Glass container (sigma 10, 0.12 fill, 1px luminous border)
/// with automatic solid-surface high-contrast fallback mode for accessibility.
class CleanGlassCard extends StatelessWidget {
  final Widget child;
  final bool highContrastFallback;
  final bool isDark;
  final EdgeInsetsGeometry padding;
  final double borderRadius;

  const CleanGlassCard({
    super.key,
    required this.child,
    this.highContrastFallback = false,
    this.isDark = true,
    this.padding = const EdgeInsets.all(20),
    this.borderRadius = 20,
  });

  @override
  Widget build(BuildContext context) {
    if (highContrastFallback) {
      return Container(
        padding: padding,
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF0B1F2E) : Colors.white,
          borderRadius: BorderRadius.circular(borderRadius),
          border: Border.all(
            color: isDark ? const Color(0xFF00F5D4) : const Color(0xFF0E7490),
            width: 1.5,
          ),
        ),
        child: child,
      );
    }

    return ClipRRect(
      borderRadius: BorderRadius.circular(borderRadius),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
        child: Container(
          padding: padding,
          decoration: BoxDecoration(
            color: isDark
                ? Colors.white.withValues(alpha: 0.12)
                : Colors.white.withValues(alpha: 0.72),
            borderRadius: BorderRadius.circular(borderRadius),
            border: Border.all(
              color: isDark
                  ? const Color(0xFF00F5D4).withValues(alpha: 0.28)
                  : const Color(0xFF3A86FF).withValues(alpha: 0.25),
              width: 1,
            ),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFF00F5D4).withValues(alpha: isDark ? 0.08 : 0.06),
                blurRadius: 24,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: child,
        ),
      ),
    );
  }
}

class GlowingVitalityRing extends StatelessWidget {
  final double score; // 0..100
  final String label;
  final bool isDark;

  const GlowingVitalityRing({
    super.key,
    required this.score,
    required this.label,
    this.isDark = true,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 148,
      height: 148,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: score.clamp(0, 100) / 100),
        duration: const Duration(milliseconds: 700),
        curve: Curves.easeOutCubic,
        builder: (context, progress, _) {
          return CustomPaint(
            painter: _GlowingRingPainter(progress: progress, isDark: isDark),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${(progress * 100).round()}%',
                    style: TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w700,
                      color: isDark ? const Color(0xFFF0FDFA) : const Color(0xFF0F172A),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: isDark ? const Color(0xFF67E8F9) : const Color(0xFF0E7490),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _GlowingRingPainter extends CustomPainter {
  final double progress;
  final bool isDark;

  _GlowingRingPainter({required this.progress, required this.isDark});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (math.min(size.width, size.height) - 14) / 2;
    final rect = Rect.fromCircle(center: center, radius: radius);

    final trackPaint = Paint()
      ..color = isDark
          ? Colors.white.withValues(alpha: 0.12)
          : const Color(0xFFCBD5E1).withValues(alpha: 0.55)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 10;
    canvas.drawCircle(center, radius, trackPaint);

    const sweepGradient = SweepGradient(
      colors: [Color(0xFF00F5D4), Color(0xFF3A86FF), Color(0xFF7B2CBF), Color(0xFF00F5D4)],
    );

    final glowPaint = Paint()
      ..shader = sweepGradient.createShader(rect)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 12
      ..strokeCap = StrokeCap.round
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 7);

    final arcPaint = Paint()
      ..shader = sweepGradient.createShader(rect)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 10
      ..strokeCap = StrokeCap.round;

    final sweepAngle = 2 * math.pi * progress;
    canvas.drawArc(rect, -math.pi / 2, sweepAngle, false, glowPaint);
    canvas.drawArc(rect, -math.pi / 2, sweepAngle, false, arcPaint);
  }

  @override
  bool shouldRepaint(_GlowingRingPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.isDark != isDark;
}

class GlowingSplineChart extends StatelessWidget {
  final List<FlSpot> spots;
  final bool isDark;

  const GlowingSplineChart({
    super.key,
    required this.spots,
    this.isDark = true,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 210,
      child: LineChart(
        LineChartData(
          gridData: FlGridData(
            show: true,
            drawVerticalLine: false,
            getDrawingHorizontalLine: (_) => FlLine(
              color: const Color(0xFF38BDF8).withValues(alpha: 0.18),
              strokeWidth: 1,
            ),
          ),
          titlesData: const FlTitlesData(
            topTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
            rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
          ),
          borderData: FlBorderData(show: false),
          lineTouchData: LineTouchData(
            touchTooltipData: LineTouchTooltipData(
              getTooltipColor: (_) => const Color(0xFF0A1C26).withValues(alpha: 0.92),
            ),
          ),
          lineBarsData: [
            LineChartBarData(
              spots: spots,
              isCurved: true,
              barWidth: 3.5,
              gradient: const LinearGradient(
                colors: [Color(0xFF00F5D4), Color(0xFF3A86FF), Color(0xFF7B2CBF)],
              ),
              shadow: Shadow(
                color: const Color(0xFF00F5D4).withValues(alpha: 0.45),
                blurRadius: 10,
              ),
              belowBarData: BarAreaData(
                show: true,
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    const Color(0xFF00F5D4).withValues(alpha: 0.28),
                    const Color(0xFF7B2CBF).withValues(alpha: 0.02),
                  ],
                ),
              ),
              dotData: const FlDotData(show: false),
            ),
          ],
        ),
      ),
    );
  }
}

class CarePlusGlassDashboardScreen extends StatefulWidget {
  const CarePlusGlassDashboardScreen({super.key});

  @override
  State<CarePlusGlassDashboardScreen> createState() => _CarePlusGlassDashboardScreenState();
}

class _CarePlusGlassDashboardScreenState extends State<CarePlusGlassDashboardScreen> {
  CarePlusAuroraTheme _theme = CarePlusAuroraTheme.obsidianTeal;
  bool _highContrast = false;
  String _loginSection = 'USER'; // USER (Patient), DOCTOR, ADMIN

  @override
  Widget build(BuildContext context) {
    final isDark = _theme == CarePlusAuroraTheme.obsidianTeal;
    final primaryText = isDark ? const Color(0xFFF0FDFA) : const Color(0xFF0F172A);
    final accentText = isDark ? const Color(0xFF67E8F9) : const Color(0xFF0E7490);

    return Scaffold(
      body: AuroraMeshBackground(
        theme: _theme,
        child: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'CarePlus AI · RecordPulse Glass',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: primaryText,
                    ),
                  ),
                  Row(
                    children: [
                      IconButton(
                        tooltip: 'Toggle High Contrast Fallback',
                        icon: Icon(
                          Icons.contrast,
                          color: isDark ? const Color(0xFF00F5D4) : const Color(0xFF0E7490),
                        ),
                        onPressed: () => setState(() => _highContrast = !_highContrast),
                      ),
                      IconButton(
                        tooltip: 'Toggle Obsidian-Teal / Pearl-Cyan',
                        icon: Icon(
                          isDark ? Icons.light_mode : Icons.dark_mode,
                          color: isDark ? const Color(0xFF00F5D4) : const Color(0xFF0E7490),
                        ),
                        onPressed: () => setState(() {
                          _theme = isDark
                              ? CarePlusAuroraTheme.pearlCyan
                              : CarePlusAuroraTheme.obsidianTeal;
                        }),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 16),
              // Explicit 3-Role Login Portal Selector (User / Doctor / Admin)
              CleanGlassCard(
                isDark: isDark,
                highContrastFallback: _highContrast,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Role-Based Login Portal (Rs. INR Billing Active)',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: accentText),
                    ),
                    const SizedBox(height: 10),
                    SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(value: 'USER', label: Text('User (Patient)')),
                        ButtonSegment(value: 'DOCTOR', label: Text('Doctor')),
                        ButtonSegment(value: 'ADMIN', label: Text('Admin')),
                      ],
                      selected: {_loginSection},
                      onSelectionChanged: (next) => setState(() => _loginSection = next.first),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _loginSection == 'ADMIN'
                          ? 'Admin validates strictly against seeded RBAC credentials (Google OAuth disabled).'
                          : 'Supports Manual Email/Password + Google OAuth 2.0 Sign-In.',
                      style: TextStyle(fontSize: 12, color: primaryText.withValues(alpha: 0.78)),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              CleanGlassCard(
                isDark: isDark,
                highContrastFallback: _highContrast,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        GlowingVitalityRing(
                          score: 92,
                          label: 'Vital Streak 9d',
                          isDark: isDark,
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text('Consultation Spend YTD', style: TextStyle(fontSize: 12, color: accentText)),
                            Text(
                              'Rs. 2,900',
                              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: primaryText),
                            ),
                            const SizedBox(height: 8),
                            Text('HbA1c Silent-Trend: 5.7%', style: TextStyle(fontSize: 12, color: accentText)),
                            Text('30-Day Readmission Risk: 18% (LOW)', style: TextStyle(fontSize: 12, color: primaryText)),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    GlowingSplineChart(
                      isDark: isDark,
                      spots: const [
                        FlSpot(0, 5.2),
                        FlSpot(1, 5.4),
                        FlSpot(2, 5.5),
                        FlSpot(3, 5.7),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              // Always-Updated Living Master Health Summary & 24/7 Continuous Sentinel
              CleanGlassCard(
                isDark: isDark,
                highContrastFallback: _highContrast,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Always-Updated Living Master Summary · 24/7 Sentinel',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: accentText),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Ingests multi-format PDF/imaging reports via LOINC/ICD-10, threads chronic conditions, and alerts critical panic thresholds.',
                      style: TextStyle(fontSize: 12, color: primaryText.withValues(alpha: 0.85)),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Sentinel Status: ACTIVE (0 Critical)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: accentText)),
                        FilledButton.icon(
                          onPressed: () {},
                          icon: const Icon(Icons.upload_file, size: 16),
                          label: const Text('Ingest Lab Report'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

