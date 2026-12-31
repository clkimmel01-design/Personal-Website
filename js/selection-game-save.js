/* The Selection Game: save rounds to the student portal.
   Uses the same sign-in as the portal (same Supabase project, same browser storage),
   so a student who is signed in to the portal is signed in here too.
   If the portal isn't set up, or nobody is signed in, the game still works and saves nothing. */
(function () {
  'use strict';
  var cfg = window.PORTAL_CONFIG || {};
  var client = (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase)
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      })
    : null;

  // Who is playing? { signedIn, coach, students: [{id, name}] }
  async function status() {
    if (!client) return { signedIn: false, students: [] };
    try {
      var s = await client.auth.getSession();
      var session = s && s.data && s.data.session;
      if (!session) return { signedIn: false, students: [] };
      var prof = await client.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
      if (prof.data && prof.data.role === 'coach') {
        // The coach plays as himself: rounds go to his own student record (made on first save).
        var mine = await client.from('student_access').select('student_id, students(first_name, last_name)')
          .eq('user_id', session.user.id).eq('relation', 'self').limit(1);
        var row = mine.data && mine.data[0];
        return {
          signedIn: true, coach: true, userId: session.user.id,
          students: [row ? { id: row.student_id, name: nameOf(row.students) || 'You' } : { id: null, name: 'You', create: true }]
        };
      }
      var st = await client.from('students').select('id, first_name, last_name').order('first_name');
      return {
        signedIn: true, coach: false,
        students: (st.data || []).map(function (r) {
          return { id: r.id, name: r.first_name + (r.last_name ? ' ' + r.last_name : '') };
        })
      };
    } catch (e) {
      return { signedIn: false, students: [], error: true };
    }
  }

  function nameOf(st) { return st ? st.first_name + (st.last_name ? ' ' + st.last_name : '') : ''; }

  // Coach only: make his own student record and link it to his login.
  async function ensureCoachStudent(userId) {
    var prof = await client.from('profiles').select('full_name').eq('id', userId).maybeSingle();
    var full = (prof.data && prof.data.full_name) || 'Coach';
    var parts = full.trim().split(/\s+/);
    var ins = await client.from('students').insert({ first_name: parts[0].slice(0, 60), last_name: parts.slice(1).join(' ').slice(0, 60) || null })
      .select('id').single();
    if (ins.error) throw ins.error;
    var link = await client.from('student_access').insert({ student_id: ins.data.id, user_id: userId, relation: 'self' });
    if (link.error) throw link.error;
    return ins.data.id;
  }

  // round: { studentId, card: [{green, pin, result}], score, obsRight, obsTotal }
  async function save(round) {
    if (!round.studentId && round.coachUserId) round.studentId = await ensureCoachStudent(round.coachUserId);
    var counts = { birdie: 0, par: 0, bogey: 0, double: 0 };
    round.card.forEach(function (h) { counts[h.result] += 1; });
    var res = await client.from('game_rounds').insert({
      student_id: round.studentId,
      holes_played: round.card.length,
      score_to_par: round.score,
      birdies: counts.birdie, pars: counts.par, bogeys: counts.bogey, doubles: counts.double,
      observe_right: round.obsRight, observe_total: round.obsTotal,
      holes: round.card.map(function (h) { return { green: h.green, pin: h.pin, result: h.result }; })
    });
    if (res.error) throw res.error;
    return true;
  }

  window.SelectionSave = { available: !!client, status: status, save: save };
})();
