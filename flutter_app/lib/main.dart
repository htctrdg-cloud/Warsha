import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:google_fonts/google_fonts.dart';

import 'screens/customers_screen.dart';
import 'screens/debts_screen.dart';
import 'screens/home_screen.dart';
import 'screens/new_sale_screen.dart';
import 'screens/onboarding_screen.dart';
import 'screens/products_screen.dart';
import 'services/local_sync_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Runs seamlessly offline if Firebase config is added later
  }

  final store = DukkaniStore();
  await store.init();
  runApp(DukkaniApp(store: store));
}

class DukkaniApp extends StatelessWidget {
  final DukkaniStore store;
  const DukkaniApp({super.key, required this.store});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: store,
      builder: (context, _) {
        return MaterialApp(
          title: 'دكاني - Dukkani',
          debugShowCheckedModeBanner: false,
          locale: const Locale('ar', 'YE'),
          supportedLocales: const [Locale('ar', 'YE'), Locale('ar')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: ThemeData(
            useMaterial3: true,
            colorSchemeSeed: const Color(0xFF1A7F4B),
            scaffoldBackgroundColor: const Color(0xFFF4F6F5),
            textTheme: GoogleFonts.cairoTextTheme(),
          ),
          home: store.onboardingDone
              ? DukkaniShell(store: store)
              : OnboardingScreen(store: store),
        );
      },
    );
  }
}

class DukkaniShell extends StatefulWidget {
  final DukkaniStore store;
  const DukkaniShell({super.key, required this.store});

  @override
  State<DukkaniShell> createState() => _DukkaniShellState();
}

class _DukkaniShellState extends State<DukkaniShell> {
  int _tabIndex = 0;

  @override
  Widget build(BuildContext context) {
    final screens = [
      HomeScreen(
        store: widget.store,
        onGoNewSale: () => setState(() => _tabIndex = 2),
        onGoDebts: () => setState(() => _tabIndex = 4),
      ),
      CustomersScreen(store: widget.store),
      NewSaleScreen(store: widget.store),
      ProductsScreen(store: widget.store),
      DebtsScreen(store: widget.store),
    ];

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF1A7F4B),
          foregroundColor: Colors.white,
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Row(
                children: [
                  Icon(Icons.storefront_rounded, size: 22),
                  SizedBox(width: 8),
                  Text('دكاني', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
                ],
              ),
              Text(
                'مرحباً يا ${widget.store.merchantName} - ${widget.store.city}',
                style: const TextStyle(fontSize: 12, color: Colors.white70),
              ),
            ],
          ),
        ),
        body: screens[_tabIndex],
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tabIndex,
          indicatorColor: const Color(0xFF1A7F4B).withValues(alpha: 0.15),
          onDestinationSelected: (i) => setState(() => _tabIndex = i),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.home_rounded), label: 'الرئيسية'),
            NavigationDestination(icon: Icon(Icons.people_rounded), label: 'زبائني'),
            NavigationDestination(icon: Icon(Icons.add_circle_rounded), label: 'بيع جديد'),
            NavigationDestination(icon: Icon(Icons.inventory_2_rounded), label: 'بضاعتي'),
            NavigationDestination(icon: Icon(Icons.receipt_long_rounded), label: 'الديون'),
          ],
        ),
      ),
    );
  }
}
