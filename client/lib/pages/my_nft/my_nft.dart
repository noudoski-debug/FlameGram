// SPDX-License-Identifier: AGPL-3.0-or-later
import 'dart:convert';

import 'package:fluffychat/widgets/matrix.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

class MyNftPage extends StatefulWidget {
  const MyNftPage({super.key});

  @override
  State<MyNftPage> createState() => _MyNftPageState();
}

class _MyNftPageState extends State<MyNftPage> {
  static const base = String.fromEnvironment('NFT_SERVICE_URL');
  List<dynamic> tokens = [];
  List<dynamic> collections = [];
  String? error;
  bool loading = false;

  Future<http.Response> request(String method, String path, [Object? body]) async {
    final token = Matrix.of(context).client.accessToken;
    final uri = Uri.parse('$base$path');
    final headers = {'Authorization': 'Bearer $token', 'Content-Type': 'application/json'};
    final response = method == 'GET'
        ? await http.get(uri, headers: headers)
        : await http.post(uri, headers: headers, body: jsonEncode(body));
    if (response.statusCode >= 400) throw Exception(response.body);
    return response;
  }

  Future<void> refresh() async {
    if (base.isEmpty) return;
    setState(() { loading = true; error = null; });
    try {
      final values = await Future.wait([request('GET', '/tokens/mine'), request('GET', '/collections')]);
      if (!mounted) return;
      setState(() { tokens = jsonDecode(values[0].body); collections = jsonDecode(values[1].body); });
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  void didChangeDependencies() { super.didChangeDependencies(); if (tokens.isEmpty && !loading && error == null) refresh(); }

  Future<String?> ask(String title) async {
    final input = TextEditingController();
    final value = await showDialog<String>(context: context, builder: (context) => AlertDialog(
      title: Text(title), content: TextField(controller: input, autofocus: true),
      actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Отмена')),
        TextButton(onPressed: () => Navigator.pop(context, input.text.trim()), child: const Text('Готово'))],
    ));
    input.dispose();
    return value;
  }

  Future<void> createCollection() async {
    final name = await ask('Название коллекции');
    if (name == null || name.isEmpty) return;
    try { await request('POST', '/collections', {'name': name}); await refresh(); }
    catch (e) { if (mounted) setState(() => error = e.toString()); }
  }

  Future<void> mint(Map<String, dynamic> collection) async {
    final name = await ask('Название NFT');
    if (name == null || name.isEmpty) return;
    try { await request('POST', '/collections/${collection['id']}/tokens', {'name': name}); await refresh(); }
    catch (e) { if (mounted) setState(() => error = e.toString()); }
  }

  Future<void> send(Map<String, dynamic> token) async {
    final client = Matrix.of(context).client;
    final rooms = client.rooms.where((room) => !room.isSpace && room.membership == .join).toList();
    final room = await showDialog<dynamic>(context: context, builder: (context) => SimpleDialog(
      title: const Text('Отправить в чат'), children: rooms.map((room) => SimpleDialogOption(
        onPressed: () => Navigator.pop(context, room), child: Text(room.getLocalizedDisplayname()),
      )).toList(),
    ));
    if (room == null) return;
    await room.sendEvent({'body': 'NFT: ${token['name']}', 'msgtype': 'com.example.mymessenger.nft',
      'nft_id': token['id'], 'collection_id': token['collection_id'], 'url': '$base/tokens/${token['id']}'}, type: 'm.room.message');
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('NFT отправлен')));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Мои NFT'), actions: [IconButton(onPressed: refresh, icon: const Icon(Icons.refresh))]),
    floatingActionButton: base.isEmpty ? null : FloatingActionButton(onPressed: createCollection, child: const Icon(Icons.add)),
    body: base.isEmpty ? const Center(child: Text('Задайте NFT_SERVICE_URL при сборке APK')) :
      loading ? const Center(child: CircularProgressIndicator()) : ListView(children: [
        if (error != null) ListTile(title: Text(error!)),
        const ListTile(title: Text('Коллекции')),
        ...collections.cast<Map<String, dynamic>>().map((c) => ListTile(title: Text(c['name']),
          trailing: IconButton(icon: const Icon(Icons.add_circle_outline), onPressed: () => mint(c)))),
        const ListTile(title: Text('Мои токены')),
        ...tokens.cast<Map<String, dynamic>>().map((t) => ListTile(title: Text(t['name']),
          subtitle: Text(t['id']), trailing: IconButton(icon: const Icon(Icons.send), onPressed: () => send(t)))),
      ]),
  );
}
