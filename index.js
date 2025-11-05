const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField } = require('discord.js');
const fs = require('fs');
const path = require('path');

const configPath = path.join(__dirname, 'config.json');

// ensure config exists
if (!fs.existsSync(configPath)) {
  fs.writeFileSync(configPath, JSON.stringify({ token: "", channels: {} }, null, 2));
  console.log("⚙️ ملف config.json تم إنشاؤه. ضع التوكن ثم شغّل البوت مجددًا.");
  process.exit();
}

let config = JSON.parse(fs.readFileSync(configPath));

if (!config.token) {
  console.log("❌ ضع التوكن في config.json ثم أعد تشغيل البوت.");
  process.exit();
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.once('ready', () => {
  console.log(`✅ تم تسجيل الدخول باسم ${client.user.tag}`);
});

// Prevent sending repeated separators in the same channel too rapidly (simple cooldown)
const channelCooldowns = new Map(); // channelId -> timestamp (ms)
const COOLDOWN_MS = 500; // small safety to avoid race loops

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (message.author.id === client.user.id) return;

  // send separator if this channel has one configured
  const image = config.channels?.[message.channel.id];
  if (image) {
    const last = channelCooldowns.get(message.channel.id) || 0;
    const now = Date.now();
    if (now - last >= COOLDOWN_MS) {
      try {
        await message.channel.send({ files: [image] }).catch(err => {
          console.error("❌ خطأ أثناء إرسال الصورة:", err);
        });
        channelCooldowns.set(message.channel.id, now);
      } catch (err) {
        console.error("❌ خطأ غير متوقع:", err);
      }
    }
  }

  // command handling
  if (!message.content.startsWith('-')) return;
  const args = message.content.slice(1).trim().split(/ +/);
  const command = args.shift()?.toLowerCase();

  if (command === 'panel') {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return message.reply("🚫 تحتاج صلاحية الأدمن لاستخدام هذا الأمر.");
    }

    const channelList = Object.keys(config.channels || {});
    const channelsField = channelList.length > 0 ? channelList.map(id => `<#${id}>`).join(", ") : "لا توجد قنوات مضافة.";

    const embed = new EmbedBuilder()
      .setTitle("📋 لوحة تحكم الفواصل")
      .setDescription("استخدم الأزرار أدناه لإدارة إعدادات البوت (صورة منفصلة لكل قناة).")
      .setColor("#2ecc71")
      .addFields(
        { name: "📡 القنوات المحددة:", value: channelsField },
        { name: "ℹ️ ملاحظة:", value: "استخدم زر 'تعيين صورة' لتعيين صورة لقناة معيّنة (منشن القناة ثم أرسل رابط/مرفق)." }
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('addChannel').setLabel('➕ إضافة قناة').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('removeChannel').setLabel('➖ حذف قناة').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('setImage').setLabel('🖼️ تعيين صورة').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('showChannels').setLabel('📜 عرض القنوات').setStyle(ButtonStyle.Secondary)
    );

    await message.reply({ embeds: [embed], components: [row] });
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;
  const member = interaction.guild.members.cache.get(interaction.user.id);
  if (!member.permissions.has(PermissionsBitField.Flags.Administrator)) {
    return interaction.reply({ content: "🚫 فقط الأدمن يمكنه التحكم.", ephemeral: true });
  }

  switch (interaction.customId) {
    case 'addChannel': {
      await interaction.reply({ content: "📡 منشن القناة اللي تبي تضيفها (أرسل رسالة تحتوي على منشن القناة الآن).", ephemeral: true });
      const filter = m => m.author.id === interaction.user.id;
      const collector = interaction.channel.createMessageCollector({ filter, max: 1, time: 20000 });
      collector.on('collect', m => {
        const channel = m.mentions.channels.first();
        if (!channel) return m.reply("❌ منشن قناة صحيحة.");
        if (!config.channels) config.channels = {};
        if (!config.channels[channel.id]) {
          config.channels[channel.id] = ""; // no image yet
          fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
          m.reply(`✅ تمت إضافة ${channel} إلى القائمة. الآن يمكنك تعيين صورة لها من خلال زر '🖼️ تعيين صورة'.`);
        } else {
          m.reply("⚠️ القناة مضافة بالفعل.");
        }
      });
      break;
    }

    case 'removeChannel': {
      await interaction.reply({ content: "🗑️ منشن القناة اللي تبي تحذفها (أرسل رسالة تحتوي على منشن القناة الآن).", ephemeral: true });
      const filter = m => m.author.id === interaction.user.id;
      const collector = interaction.channel.createMessageCollector({ filter, max: 1, time: 20000 });
      collector.on('collect', m => {
        const channel = m.mentions.channels.first();
        if (!channel) return m.reply("❌ منشن قناة صحيحة.");
        if (config.channels && config.channels[channel.id] !== undefined) {
          delete config.channels[channel.id];
          fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
          m.reply(`✅ تم حذف ${channel} من القائمة.`);
        } else {
          m.reply("⚠️ القناة غير موجودة في القائمة.");
        }
      });
      break;
    }

    case 'setImage': {
      await interaction.reply({ content: "🖼️ أرسل الآن رسالة تحتوي على منشن القناة ثم رابط الصورة أو أرفق صورة (مثال: #general <link>), لديك 30 ثانية.", ephemeral: true });
      const filter = m => m.author.id === interaction.user.id;
      const collector = interaction.channel.createMessageCollector({ filter, max: 1, time: 30000 });
      collector.on('collect', m => {
        const channel = m.mentions.channels.first();
        if (!channel) return m.reply("❌ منشن قناة صحيحة داخل الرسالة.");
        let img = m.attachments.first()?.url || m.content.replace(/<#[0-9]+>/g, '').trim();
        if (!img.startsWith("http")) return m.reply("❌ أرسل رابط صالح أو أرفق صورة.");
        if (!config.channels) config.channels = {};
        config.channels[channel.id] = img;
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
        m.reply(`✅ تم تعيين الصورة للقناة ${channel} بنجاح!`);
      });
      break;
    }

    case 'showChannels': {
      const channelEntries = Object.entries(config.channels || {});
      if (channelEntries.length === 0) {
        await interaction.reply({ content: "لا توجد قنوات مضافة.", ephemeral: true });
        return;
      }

      const desc = channelEntries.map(([id, url]) => `<#${id}> — ${url || "_لم يتم تعيين صورة بعد_"}`).join("\n");
      const embed = new EmbedBuilder()
        .setTitle("📜 القنوات والصور المعينة")
        .setDescription(desc)
        .setColor("#3498db");

      await interaction.reply({ embeds: [embed], ephemeral: true });
      break;
    }
  }
});

client.login(config.token);