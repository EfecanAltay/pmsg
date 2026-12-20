use pmsg_core::{Action, Presence, Session};
use serde_json::{json, Value};
fn apply(s: &mut Session, action: Value) -> Result<(), String> {
    s.apply(serde_json::from_value::<Action>(action).unwrap())
}
#[test]
fn session_roundtrip() {
    let s = Session::demo();
    assert!(s.messages.iter().all(|m| s.person(m.peer).is_ok()));
    let wire = serde_json::to_string(&s).unwrap();
    assert_eq!(
        serde_json::from_str::<Session>(&wire).unwrap().people.len(),
        8
    );
}
#[test]
fn send_retains_format_and_unicode() {
    let mut s = Session::demo();
    apply(
        &mut s,
        json!({"type":"send","peer":2,"text":"  İyi geceler 🌙 ","time":"23:59","style":"bold"}),
    )
    .unwrap();
    let m = s.messages.last().unwrap();
    assert_eq!(
        (m.peer, m.text.as_str(), m.mine),
        (2, "İyi geceler 🌙", true)
    );
    assert_eq!(serde_json::to_value(m).unwrap()["style"], "bold");
}
#[test]
fn invalid_commands_are_atomic() {
    let mut s = Session::demo();
    let before = serde_json::to_string(&s).unwrap();
    for a in [
        json!({"type":"send","peer":1,"text":"   ","time":"23:59"}),
        json!({"type":"send","peer":1,"text":"x".repeat(4001),"time":"23:59"}),
        json!({"type":"nudge","peer":99,"time":"12:00"}),
        json!({"type":"nudge","peer":1,"time":"24:00"}),
        json!({"type":"nudge","peer":1,"time":"é:88"}),
        json!({"type":"add","name":" ","favorite":false}),
        json!({"type":"profile","name":"Ada","mood":"ok","pic":11}),
    ] {
        assert!(apply(&mut s, a).is_err());
        assert_eq!(serde_json::to_string(&s).unwrap(), before);
    }
}
#[test]
fn clear_is_scoped_to_peer() {
    let mut s = Session::demo();
    apply(&mut s, json!({"type":"nudge","peer":2,"time":"12:00"})).unwrap();
    assert!(s.messages.last().unwrap().nudge);
    apply(&mut s, json!({"type":"clear","peer":1})).unwrap();
    assert!(s.messages.iter().all(|m| m.peer != 1));
    assert!(s.messages.iter().any(|m| m.peer == 2));
    assert_eq!(s.revision, 2);
}
#[test]
fn profile_and_contacts() {
    let mut s = Session::demo();
    apply(
        &mut s,
        json!({"type":"profile","name":"Efe","mood":"Merhaba","pic":2}),
    )
    .unwrap();
    apply(&mut s, json!({"type":"status","status":"away"})).unwrap();
    apply(
        &mut s,
        json!({"type":"add","name":" Ada ","favorite":false}),
    )
    .unwrap();
    let id = s.people.last().unwrap().id;
    apply(&mut s, json!({"type":"favorite","peer":id})).unwrap();
    assert_eq!(s.me.status, Presence::Away);
    assert_eq!(s.me.name, "Efe");
    assert_eq!(s.person(id).unwrap().name, "Ada");
    assert!(s.person(id).unwrap().favorite);
}
#[test]
fn wire_enums_are_closed() {
    assert!(serde_json::from_value::<Action>(json!({"type":"status","status":"unknown"})).is_err());
    assert!(serde_json::from_value::<Action>(json!({"type":"settings","settings":{"theme":"bad","timestamps":true,"motion":false,"enter":true}})).is_err());
}
