//! Piko Messanger's transport-independent local session and validated commands.
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Presence {
    Online,
    Busy,
    Away,
    Offline,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Person {
    pub id: u32,
    pub name: String,
    pub mood: String,
    pub status: Presence,
    pub pic: u8,
    pub favorite: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Style {
    #[default]
    Normal,
    Bold,
    Italic,
    Blue,
    Purple,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Message {
    pub peer: u32,
    pub mine: bool,
    pub text: String,
    pub time: String,
    #[serde(default)]
    pub nudge: bool,
    #[serde(default)]
    pub style: Style,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Ocean,
    Lilac,
    Mint,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Settings {
    pub timestamps: bool,
    pub motion: bool,
    pub enter: bool,
    pub theme: Theme,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Session {
    pub revision: u64,
    pub me: Person,
    pub people: Vec<Person>,
    pub messages: Vec<Message>,
    pub settings: Settings,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    Send {
        peer: u32,
        text: String,
        time: String,
        #[serde(default)]
        style: Style,
    },
    Nudge {
        peer: u32,
        time: String,
    },
    Profile {
        name: String,
        mood: String,
        pic: u8,
    },
    Status {
        status: Presence,
    },
    Add {
        name: String,
        favorite: bool,
    },
    Favorite {
        peer: u32,
    },
    Clear {
        peer: u32,
    },
    Settings {
        settings: Settings,
    },
}

fn name(value: &str) -> Result<String, String> {
    let s = value.trim();
    if !(1..=40).contains(&s.chars().count()) || s.chars().any(char::is_control) {
        return Err("Ad 1–40 karakter olmalı.".into());
    }
    Ok(s.to_owned())
}

impl Session {
    pub fn demo() -> Self {
        serde_json::from_str(include_str!("../../../ui/app/demo.json"))
            .expect("valid bundled demo data")
    }

    pub fn person(&self, id: u32) -> Result<&Person, String> {
        self.people
            .iter()
            .find(|c| c.id == id)
            .ok_or_else(|| "Kişi bulunamadı.".into())
    }

    fn append(
        &mut self,
        peer: u32,
        text: String,
        time: String,
        nudge: bool,
        style: Style,
    ) -> Result<(), String> {
        self.person(peer)?;
        let time_ok = time.len() == 5
            && time.as_bytes()[2] == b':'
            && time
                .bytes()
                .enumerate()
                .all(|(i, b)| i == 2 || b.is_ascii_digit())
            && &time[..2] < "24"
            && &time[3..] < "60";
        if !time_ok {
            return Err("Geçersiz saat.".into());
        }
        let text = text.trim();
        if (!nudge && text.is_empty()) || text.chars().count() > 4000 {
            return Err("Mesaj 1–4000 karakter olmalı.".into());
        }
        self.messages.push(Message {
            peer,
            mine: true,
            text: text.into(),
            time,
            nudge,
            style,
        });
        Ok(())
    }

    /// Rejected commands never change state or advance the revision.
    pub fn apply(&mut self, action: Action) -> Result<(), String> {
        match action {
            Action::Send {
                peer,
                text,
                time,
                style,
            } => self.append(peer, text, time, false, style)?,
            Action::Nudge { peer, time } => {
                self.append(peer, String::new(), time, true, Style::Normal)?
            }
            Action::Status { status } => self.me.status = status,
            Action::Profile { name: n, mood, pic } => {
                if pic > 8 || mood.chars().count() > 100 {
                    return Err("Geçersiz profil.".into());
                }
                self.me.name = name(&n)?;
                self.me.mood = mood.trim().to_owned();
                self.me.pic = pic;
            }
            Action::Add { name: n, favorite } => {
                let id = self.people.iter().map(|p| p.id).max().unwrap_or(0) + 1;
                self.people.push(Person {
                    id,
                    name: name(&n)?,
                    status: Presence::Offline,
                    mood: "Çevrimdışı".into(),
                    pic: (id % 9) as u8,
                    favorite,
                });
            }
            Action::Favorite { peer } => {
                let c = self
                    .people
                    .iter_mut()
                    .find(|p| p.id == peer)
                    .ok_or("Kişi bulunamadı.")?;
                c.favorite = !c.favorite;
            }
            Action::Clear { peer } => {
                self.person(peer)?;
                self.messages.retain(|m| m.peer != peer);
            }
            Action::Settings { settings } => self.settings = settings,
        }
        self.revision += 1;
        Ok(())
    }
}
