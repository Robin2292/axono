-- Axono.app：双击选择一个部件项目，在浏览器里打开查看器。
-- 应用开着时服务一直在；从程序坞退出 Axono（⌘Q）会停止它启动的全部服务。
-- 再次点击程序坞图标，可以打开另一个项目。

property otherLabel : "打开其他文件夹…"

on run
	pickAndOpen()
end run

on reopen
	pickAndOpen()
end reopen

on open theItems
	repeat with anItem in theItems
		openProject(POSIX path of anItem)
	end repeat
end open

on quit
	try
		do shell script quoted form of helperPath() & " stopall"
	end try
	continue quit
end quit

on helperPath()
	return POSIX path of (path to resource "launch.sh")
end helperPath

on pickAndOpen()
	set recentText to ""
	try
		set recentText to do shell script quoted form of helperPath() & " recent"
	end try
	set recentList to {}
	if recentText is not "" then set recentList to paragraphs of recentText
	set chosenPath to missing value
	if (count of recentList) > 0 then
		set choices to recentList & {otherLabel}
		set picked to choose from list choices with title "Axono" with prompt "打开哪个项目？" default items {item 1 of recentList} OK button name "打开" cancel button name "取消"
		if picked is false then return
		if (item 1 of picked) is not otherLabel then set chosenPath to item 1 of picked
	end if
	if chosenPath is missing value then
		try
			set chosenPath to POSIX path of (choose folder with prompt "选择含有 axono.yaml 的项目文件夹")
		on error number -128
			return
		end try
	end if
	openProject(chosenPath)
end pickAndOpen

on openProject(projectPath)
	try
		set theURL to do shell script quoted form of helperPath() & " start " & quoted form of projectPath
		open location theURL
	on error errText
		if errText contains "NOT_A_PROJECT" then
			display alert "这不是 Axono 项目" message ("所选文件夹里没有 axono.yaml：" & return & projectPath) as warning
		else
			display alert "查看器没能启动" message ("日志在 ~/Library/Logs/Axono/。" & return & return & errText) as critical
		end if
	end try
end openProject
