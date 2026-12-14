import 'package:flutter/material.dart';
import '../services/local_sync_service.dart';

class OnboardingScreen extends StatefulWidget {
  final DukkaniStore store;
  const OnboardingScreen({super.key, required this.store});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _pageController = PageController();
  final _nameController = TextEditingController(text: 'أبو محمد');
  int _pageIndex = 0;

  final _slides = const [
    (
      title: 'سجل بيعك',
      subtitle: 'سجل كل بيعة بضغطة زر — نقدي، دين، أو عبر المحافظ اليمنية.',
      icon: Icons.menu_book_rounded,
    ),
    (
      title: 'تابع ديونك',
      subtitle: 'اعرف كم باقي على كل زبون، وذكره برسالة واتساب بلمسة واحدة.',
      icon: Icons.people_alt_rounded,
    ),
    (
      title: 'اعرف ربحك',
      subtitle: 'شوف ربحك اليوم، هذا الأسبوع، وهذا الشهر بكل بساطة.',
      icon: Icons.trending_up_rounded,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final isLast = _pageIndex == _slides.length - 1;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: const Color(0xFFF4F6F5),
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.storefront_rounded, color: Color(0xFF1A7F4B), size: 28),
                        SizedBox(width: 8),
                        Text(
                          'دكاني',
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF1A7F4B),
                          ),
                        ),
                      ],
                    ),
                    TextButton(
                      onPressed: () => widget.store.completeOnboarding(_nameController.text),
                      child: const Text('تخطي', style: TextStyle(fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
                Expanded(
                  child: PageView.builder(
                    controller: _pageController,
                    itemCount: _slides.length,
                    onPageChanged: (i) => setState(() => _pageIndex = i),
                    itemBuilder: (context, index) {
                      final slide = _slides[index];
                      return Center(
                        child: Container(
                          padding: const EdgeInsets.all(24),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.04),
                                blurRadius: 12,
                              ),
                            ],
                          ),
                          child: SingleChildScrollView(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 80,
                                  height: 80,
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF1A7F4B).withValues(alpha: 0.1),
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Icon(slide.icon, size: 42, color: const Color(0xFF1A7F4B)),
                                ),
                                const SizedBox(height: 20),
                                Text(
                                  slide.title,
                                  style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
                                ),
                                const SizedBox(height: 10),
                                Text(
                                  slide.subtitle,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(fontSize: 16, color: Colors.black54, height: 1.5),
                                ),
                                if (index == _slides.length - 1) ...[
                                  const SizedBox(height: 20),
                                  TextField(
                                    controller: _nameController,
                                    decoration: InputDecoration(
                                      labelText: 'اسمك يا صاحب الدكان',
                                      border: OutlineInputBorder(
                                        borderRadius: BorderRadius.circular(16),
                                      ),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 58,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF1A7F4B),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    ),
                    onPressed: () {
                      if (!isLast) {
                        _pageController.nextPage(
                          duration: const Duration(milliseconds: 250),
                          curve: Curves.easeOut,
                        );
                      } else {
                        widget.store.completeOnboarding(_nameController.text);
                      }
                    },
                    child: Text(
                      isLast ? 'ابدأ استخدام دكاني' : 'التالي',
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
